import { Router, type Request } from 'express';
import { z } from 'zod';
import { clientPrisma as prisma, Prisma } from '@blobinfini/database';
import { requireAuth, requireVerifiedEmail } from '../auth/auth.guard';
import { requireRiderRole } from './profile.guard';
import { validate } from '../../middleware/validate';
import {
  ensureBucket, presignPutObject, publicUrlForKey,
  getObjectFirstBytes, deleteObject, __setTestGetObjectMock,
} from '../../lib/s3';
import { registerPendingUpload, claimUploadToken } from '../../lib/upload-token';
import { detectMagicBytes } from '../../lib/magic-bytes';
import { sanitizeStoredImage } from '../../lib/image-sanitize';
import { sendAccountDeletionCancelledEmail, sendAccountDeletionEmail } from '../../lib/mailer';
import { lookup as mimeLookup, extension as mimeExtension } from 'mime-types';
import crypto from 'crypto';
import { cacheService, CacheKeys } from '../../services/cache.service';
import { gdprExportService } from '../../services/gdpr-export.service';
import rateLimit from 'express-rate-limit';
import { securityAlertService } from '../../services/security-alert.service';
import { secureLogger } from '../../utils/secure-logger';
import { getClientIp } from '../../lib/client-ip';
import { hashIpHmacSafe, hashIpForRateLimitKey } from '../../lib/hash-ip';
import { coarsenOptionalCoordinate, LESSON_SPOT_DECIMALS } from '../../lib/location-precision';
import {
  assertFranceLaunchLocationInput,
  isFranceLaunchGuardError,
} from '../../lib/france-launch-guard';
import {
  notifyNearbyProsForLessonSilent,
  type LessonNotificationInput,
} from '../../services/lesson-notification.service';
import type { FanoutTriggerReason } from '../../services/lesson-fanout.repository';

/**
 * Distance géodésique entre deux points GPS (formule de Haversine).
 * Retourne les mètres. Utilisé pour le guard re-fanout (seuil 100 m).
 */
function haversineDistanceMeters(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
): number {
  const R = 6_371_000;
  const p = Math.PI / 180;
  const dLat = (lat2 - lat1) * p;
  const dLng = (lng2 - lng1) * p;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Retourne true si la nouvelle position est à plus de 100 m de l'ancienne.
 * Si l'ancienne position est inconnue (null), considère que la position a changé.
 */
function locationMovedOver100m(
  prevLat: number | null | undefined,
  prevLng: number | null | undefined,
  newLat: number,
  newLng: number,
): boolean {
  if (prevLat == null || prevLng == null) return true;
  return haversineDistanceMeters(prevLat, prevLng, newLat, newLng) > 100;
}

export const profileRouter = Router();
profileRouter.use(requireAuth, requireVerifiedEmail);

function riderProfileToResponse(
  rp: { photoUrl?: string | null } & Record<string, unknown>,
  userId: string,
) {
  const { photoUrl, ...rest } = rp;
  const hasPhoto = photoUrl !== null && photoUrl !== undefined;
  return { ...rest, hasPhoto, photoEndpoint: hasPhoto ? `/media/users/${userId}/photo` : null };
}

// Finalize rate limiter : 10 req/5min/userId.
// Justification : un finalize légitime coûte 1 Lua + 1 HeadObject + 1 GetObject.
// Sans limite, un user authentifié peut saturer Redis/MinIO via boucle de finalizations.
// 10/5min = généreux pour les retries légitimes, bloquant pour l'automatisation.
// skip en NODE_ENV=test (sauf ENABLE_RATE_LIMIT_IN_TESTS=true) — cohérent avec le projet.
const finalizeRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && !process.env.ENABLE_RATE_LIMIT_IN_TESTS,
  keyGenerator: (req) => {
    const userId = (req as any).user?.id;
    if (userId) return `finalize:user:${userId}`;
    const ip = getClientIp(req) ?? req.socket?.remoteAddress;
    return ip ? `finalize:ip:${hashIpForRateLimitKey(ip)}` : 'finalize:anonymous';
  },
  handler: (_req, res) => {
    res.status(429).json({ error: 'RATE_LIMIT_EXCEEDED', message: 'Trop de tentatives. Réessayez dans 5 minutes.' });
  },
});

// GDPR Export rate limiter: max 3 exports per hour per user
const exportRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3,
  message: 'Trop de demandes d\'export. Veuillez réessayer dans une heure.',
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Rate limit per authenticated user
    const userId = (req as any).user?.id;
    if (userId) {
      return `user:${userId}`;
    }
    const ip = getClientIp(req) ?? req.socket?.remoteAddress;
    return ip ? hashIpForRateLimitKey(ip) : 'anonymous';
  },
});

const sexEnum = z.enum(['FEMALE', 'MALE', 'OTHER', 'UNSPECIFIED']);

const upsertSchema = z.object({
  displayName: z.string().min(1).max(60).optional().or(z.literal('').transform(() => undefined)),
  bio: z.string().max(1000).optional().or(z.literal('').transform(() => undefined)),
  sex: sexEnum.optional(),
  maxDistanceKm: z.number().int().min(1).max(500).optional(),
  emailNotif: z.boolean().optional(),
  // photoUrl ne peut être mis à jour que via POST /profile/photo/finalize.
  // Seul le clear explicite (null) est autorisé ici.
  photoUrl: z.null().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  // Lesson intent (visible on BloboMap Pro)
  wantsLesson: z.boolean().optional(),
  lessonSport: z.enum(['surf','kitesurf']).nullable().optional().or(z.literal('').transform(() => null)),
  lessonLevel: z.enum(['beginner','intermediate','advanced']).nullable().optional().or(z.literal('').transform(() => null)),
  // lessonDate :
  //   - clé absente → undefined : un PUT partiel ne doit jamais effacer la date
  //     d'une demande active (l'ancien transform renvoyait null même sur clé
  //     absente, ce qui écrasait la date en DB à chaque update de profil)
  //   - null / '' → null : clear explicite
  //   - chaîne → doit être une date valide et pas dans le passé (UTC), sinon 400
  lessonDate: z
    .string()
    .nullish()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return new Date(val);
    })
    .refine((v) => v == null || !Number.isNaN(v.getTime()), {
      message: 'lessonDate invalide (format attendu : YYYY-MM-DD).',
    })
    .refine((v) => {
      if (v == null || Number.isNaN(v.getTime())) return true; // déjà rejeté au refine précédent
      const startOfTodayUtc = new Date(new Date().toISOString().slice(0, 10));
      return v.getTime() >= startOfTodayUtc.getTime();
    }, { message: 'lessonDate ne peut pas être dans le passé.' }),
  lessonPlace: z.string().max(200).nullable().optional().or(z.literal('').transform(() => null)),
  lessonStudentCount: z.number().int().min(1).max(6).nullable().optional(),
  // Coordonnées du lieu demandé — source de vérité pour le pin BloboMap.
  // Doivent être fournies ensemble ou omises ensemble (both-or-none).
  lessonLat: z.number().min(-90).max(90).nullable().optional(),
  lessonLng: z.number().min(-180).max(180).nullable().optional(),
}).superRefine((data, ctx) => {
  // Both-or-none : fournir une seule des deux coordonnées est une erreur de structure.
  // Validé ici (Zod) ET en DB (CHECK constraint) — deux lignes de défense.
  const hasLat = data.lessonLat != null;
  const hasLng = data.lessonLng != null;
  if (hasLat !== hasLng) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'lessonLat et lessonLng doivent être fournis ensemble.',
      path: [hasLat ? 'lessonLng' : 'lessonLat'],
    });
  }
});

const adminUpsertSchema = z.object({
  displayName: z.string().min(1).max(60).optional().or(z.literal('').transform(() => undefined)),
});

profileRouter.get('/me', async (req, res) => { // authz-guard-ok: role-dispatched; PRO→403+securityAlert, ADMIN→AdminProfile, RIDER→RiderProfile
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Récupérer le rôle et l'email de l'utilisateur
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, email: true }
    });

    if (!user) return res.status(404).json({ error: 'User not found' });

    // Gérer selon le rôle
    // Block PRO users from accessing RIDER profiles
    if (user.role === 'PRO') {
      // Extract IP and User-Agent for security audit
      const clientIp = getClientIp(req) ?? undefined;
      const userAgent = req.get('user-agent');

      // Report security violation to admin
      await securityAlertService.reportProToRiderViolation(
        userId,
        'GET /profile/me',
        user.email,
        clientIp,
        userAgent
      );

      secureLogger.warn('PROFILE_PRO_ACCESS_RIDER_DENIED', { userId });
      return res.status(403).json({
        error: 'Accès refusé : Les comptes PRO ne peuvent pas accéder aux profils RIDER. Utilisez /pro/me à la place.',
        message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
      });
    }

    if (user.role === 'ADMIN') {
      let ap = await prisma.adminProfile.findUnique({ where: { userId } });
      if (!ap) {
        ap = await prisma.adminProfile.create({ data: { userId } });
      }
      return res.json(ap);
    }

    if (user.role === 'RIDER') {
      // Check cache first for rider profile
      const cachedProfile = await cacheService.getProfile(userId);
      if (cachedProfile && cacheService.isAvailable()) {
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          secureLogger.debug('PROFILE_CACHE_HIT', { userId });
        }
        return res.json(riderProfileToResponse(cachedProfile as { photoUrl?: string | null } & Record<string, unknown>, userId));
      }

      // Comportement existant pour les riders, sécurisé contre les accès concurrents
      // Utiliser upsert pour éviter l'erreur "Unique constraint failed on the fields: (`userId`)"
      const rp = await prisma.riderProfile.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });

      // Cache the profile for future requests (raw DB object — transform happens at response boundary)
      if (cacheService.isAvailable()) {
        await cacheService.setProfile(userId, rp, 600); // 10 minutes cache
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          secureLogger.debug('PROFILE_CACHE_SET', { userId });
        }
      }

      return res.json(riderProfileToResponse(rp, userId));
    }

    // Invalid role
    secureLogger.warn('PROFILE_INVALID_ROLE_ACCESS_DENIED', { userId });
    return res.status(403).json({
      error: 'Accès refusé : Rôle invalide pour cet endpoint.',
      message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
    });
  } catch (err) {
    secureLogger.error('PROFILE_GET_ME_ERROR', { error: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack?.split('\n').slice(0, 3).join(' | ') : undefined });
    return res.status(500).json({ error: 'Internal error' });
  }
});

profileRouter.put('/me', validate(upsertSchema), async (req, res) => { // authz-guard-ok: role-dispatched; PRO→403+securityAlert, handles ADMIN and RIDER separately
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Log incoming request (dev only)
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      secureLogger.debug('PROFILE_UPDATE_REQUEST', { fields: Object.keys(req.body ?? {}) });
    }

    // Récupérer le rôle et l'email de l'utilisateur
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, email: true }
    });

    if (!user) return res.status(404).json({ error: 'User not found' });

    // Gérer selon le rôle
    // Block PRO users from modifying RIDER profiles
    if (user.role === 'PRO') {
      // Extract IP and User-Agent for security audit
      const clientIp = getClientIp(req) ?? undefined;
      const userAgent = req.get('user-agent');

      // Report security violation to admin
      await securityAlertService.reportProToRiderViolation(
        userId,
        'PUT /profile/me',
        user.email,
        clientIp,
        userAgent
      );

      secureLogger.warn('PROFILE_PRO_MODIFY_RIDER_DENIED', { userId });
      return res.status(403).json({
        error: 'Accès refusé : Les comptes PRO ne peuvent pas modifier les profils RIDER. Utilisez /pro/me à la place.',
        message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
      });
    }

    if (user.role === 'ADMIN') {
      const body = adminUpsertSchema.parse(req.body); // already validated but keeping existing parse for transformations
      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        secureLogger.debug('PROFILE_ADMIN_UPDATE_REQUEST', { userId, fields: Object.keys(body) });
      }
      const ap = await prisma.adminProfile.upsert({
        where: { userId },
        create: { userId, ...body },
        update: { ...body },
      });
      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        secureLogger.debug('PROFILE_ADMIN_UPDATED', { userId, profileId: ap.id });
      }
      return res.json(ap);
    }

    if (user.role === 'RIDER') {
      // Comportement existant pour les riders
      // Body is already validated and parsed by the validate middleware.
      // On copie pour éviter toute mutation de req.body (alias non safe).
      const body = { ...req.body };
      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        secureLogger.debug('PROFILE_RIDER_UPDATE_REQUEST', { userId, fields: Object.keys(body ?? {}) });
      }

      // Mode strict : wantsLesson=true sans coordonnées de cours → 400.
      // Règle produit : un rider ne peut pas activer une demande sans localiser
      // son spot. "Juste une ville" dans lessonPlace ne suffit pas — le champ
      // est un label d'affichage, pas une source de coords. Le rider doit
      // capturer sa position GPS via le formulaire.
      if (body.wantsLesson === true && (body.lessonLat == null || body.lessonLng == null)) {
        return res.status(400).json({
          error: 'LESSON_COORDS_REQUIRED',
          message: 'lessonLat et lessonLng sont requis pour activer une demande de cours.',
        });
      }

      // Mode strict : wantsLesson=true sans sport → 400.
      // Sans sport, la demande n'émettrait aucun fanout (le filtre par préférence
      // des pros exige un sport) tout en apparaissant dans les deux filtres de la
      // BloboMap — incohérence supprimée en exigeant le sport dès l'activation.
      if (body.wantsLesson === true && !body.lessonSport) {
        return res.status(400).json({
          error: 'LESSON_SPORT_REQUIRED',
          message: 'lessonSport est requis pour activer une demande de cours.',
        });
      }

      // Guard France-only sur les coordonnées de demande de cours.
      // Appliqué avant tout write : coordonnées hors-France → 403.
      if (body.lessonLat != null) {
        assertFranceLaunchLocationInput({ lat: body.lessonLat, lng: body.lessonLng });
      }

      // Quand wantsLesson passe à false, on efface les coords pour éviter
      // des coordonnées orphelines qui réapparaîtraient à la réactivation.
      if (body.wantsLesson === false) {
        body.lessonLat = null;
        body.lessonLng = null;
      }

      // Précision réduite avant tout enregistrement (voir lib/location-precision).
      body.lat = coarsenOptionalCoordinate(body.lat);
      body.lng = coarsenOptionalCoordinate(body.lng);
      body.lessonLat = coarsenOptionalCoordinate(body.lessonLat, LESSON_SPOT_DECIMALS);
      body.lessonLng = coarsenOptionalCoordinate(body.lessonLng, LESSON_SPOT_DECIMALS);

      // Snapshot avant upsert : détection des changements métier lesson request.
      const prevProfile = await prisma.riderProfile.findUnique({
        where: { userId },
        select: { wantsLesson: true, lessonLat: true, lessonLng: true, lessonSport: true },
      });

      const rp = await prisma.riderProfile.upsert({
        where: { userId },
        create: { userId, ...body },
        update: { ...body },
      });

      // Guard fanout :
      //   Déclenche uniquement si wantsLesson est actif ET qu'un sport est fourni.
      //   Sport obligatoire : un fanout sans sport notifie tous les pros sans filtre
      //   de préférence → bruit inacceptable pour les pros côté kite ou côté surf.
      //   Conditions de déclenchement (au moins une) :
      //     1. wantsLesson passe false → true
      //     2. Déplacement géographique > 100 m (Haversine — évite les re-fanouts
      //        sur float epsilon ou mêmes coords re-soumises)
      //     3. Changement de sport demandé (surf ↔ kitesurf)
      const lessonSport = (body.lessonSport as 'surf' | 'kitesurf' | null | undefined) ?? null;
      const lessonNowActive = body.wantsLesson === true && body.lessonLat != null && body.lessonLng != null;
      if (lessonNowActive) {
        if (!lessonSport) {
          secureLogger.info('LESSON_FANOUT_SKIPPED_NO_SPORT', { userId });
        } else {
          const wasActive = prevProfile?.wantsLesson ?? false;
          const moved = locationMovedOver100m(
            prevProfile?.lessonLat,
            prevProfile?.lessonLng,
            body.lessonLat as number,
            body.lessonLng as number,
          );
          const sportChanged =
            (prevProfile?.lessonSport ?? null) !== lessonSport;

          if (!wasActive || moved || sportChanged) {
            const triggerReason: FanoutTriggerReason = !wasActive
              ? 'ACTIVATED'
              : sportChanged
                ? 'SPORT_CHANGED'
                : 'LOCATION_CHANGED';

            const fanoutInput: LessonNotificationInput = {
              riderId: userId,
              lessonLat: body.lessonLat as number,
              lessonLng: body.lessonLng as number,
              lessonSport,
              triggerReason,
            };
            notifyNearbyProsForLessonSilent(fanoutInput);
          }
        }
      }

      // Invalidate profile cache after update
      if (cacheService.isAvailable()) {
        await cacheService.del(`profile:${userId}`);
        // Also invalidate related matching cache if location changed
        if (body.lat || body.lng) {
          await cacheService.invalidateMatching();
        }
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          secureLogger.debug('PROFILE_CACHE_INVALIDATED', {
            userId,
            invalidatedMatching: Boolean(body.lat || body.lng),
          });
        }
      }

      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        secureLogger.debug('PROFILE_RIDER_UPDATED', { userId, profileId: rp.id });
      }
      return res.json(riderProfileToResponse(rp, userId));
    }

    // Invalid role
    secureLogger.warn('PROFILE_INVALID_ROLE_MODIFY_DENIED', { userId });
    return res.status(403).json({
      error: 'Accès refusé : Rôle invalide pour cet endpoint.',
      message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
    });
  } catch (err: any) {
    // eslint-disable-next-line no-console
    secureLogger.error('PROFILE_UPDATE_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    if (err?.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: err.errors });
    }
    if (isFranceLaunchGuardError(err)) {
      return res.status(err.status).json({
        error: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      });
    }
    return res.status(500).json({ error: 'Internal error' });
  }
});

// Disciplines (sport + level) CRUD
const sportEnum = ['surf', 'kitesurf'] as const;
const levelEnum = ['beginner', 'intermediate', 'advanced'] as const;
const disciplineSchema = z.object({ sport: z.enum(sportEnum), level: z.enum(levelEnum) });

profileRouter.get('/disciplines', requireRiderRole, async (req, res) => {
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const rp = await prisma.riderProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!rp) return res.json([]);
    const items = await prisma.riderDiscipline.findMany({ where: { profileId: rp.id }, select: { sport: true, level: true } });
    return res.json(items);
  } catch {
    return res.status(500).json({ error: 'Internal error' });
  }
});

profileRouter.put('/disciplines', requireRiderRole, async (req, res) => {
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = z.array(disciplineSchema).max(10).parse(req.body || []);
    let rp = await prisma.riderProfile.findUnique({ where: { userId } });
    if (!rp) rp = await prisma.riderProfile.create({ data: { userId } });

    // Replace strategy: clear then insert — one level per sport (last wins),
    // atomically so a concurrent PUT cannot interleave between delete and insert.
    const deduped = Array.from(
      new Map(body.map((b) => [b.sport, { profileId: rp.id, sport: b.sport, level: b.level }])).values(),
    );
    const after = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.riderDiscipline.deleteMany({ where: { profileId: rp.id } });
      if (deduped.length > 0) {
        await tx.riderDiscipline.createMany({ data: deduped, skipDuplicates: true });
      }
      return tx.riderDiscipline.findMany({ where: { profileId: rp.id }, select: { sport: true, level: true } });
    });
    return res.json(after);
  } catch (err: any) {
    if (err?.name === 'ZodError') return res.status(400).json({ error: 'Invalid input', details: err.errors });
    return res.status(500).json({ error: 'Internal error' });
  }
});

// Generate a pre-signed URL for direct upload to S3/MinIO
profileRouter.post('/photo/upload-url', validate(z.object({ contentType: z.string().min(1) })), async (req, res) => { // authz-guard-ok: inline role guard; PRO+ADMIN blocked with securityAlert, only RIDER proceeds to S3
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Block PRO users from uploading to RIDER photo bucket
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, email: true }
    });

    if (!user) return res.status(404).json({ error: 'User not found' });

    // Extract IP and User-Agent for security audit
    const clientIp = getClientIp(req) ?? undefined;
    const userAgent = req.get('user-agent');

    if (user.role === 'PRO') {
      // Report security violation to admin
      await securityAlertService.reportProToRiderViolation(
        userId,
        'POST /profile/photo/upload-url',
        user.email,
        clientIp,
        userAgent
      );

      secureLogger.warn('PROFILE_PRO_UPLOAD_RIDER_PHOTO_DENIED', { userId });
      return res.status(403).json({
        error: 'Accès refusé : Les comptes PRO ne peuvent pas uploader de photos RIDER. Utilisez /pro/photo/upload-url à la place.',
        message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
      });
    }

    if (user.role === 'ADMIN') {
      // ⚠️ CRITICAL: Even ADMIN should trigger alert (potential compromised account)
      await securityAlertService.reportAdminToRiderViolation(
        userId,
        'POST /profile/photo/upload-url',
        user.email,
        clientIp,
        userAgent
      );

      secureLogger.warn('PROFILE_ADMIN_UPLOAD_RIDER_PHOTO_DENIED', { userId });
      return res.status(403).json({
        error: 'Accès refusé : Les comptes ADMIN ne peuvent pas uploader de photos RIDER directement.',
        message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
      });
    }

    if (user.role !== 'RIDER') {
      // Report security violation to admin
      await securityAlertService.reportInvalidRoleViolation(
        userId,
        user.role || 'UNKNOWN',
        'POST /profile/photo/upload-url',
        user.email,
        clientIp,
        userAgent
      );

      secureLogger.warn('PROFILE_INVALID_ROLE_UPLOAD_PHOTO_DENIED', { userId, role: user.role });
      return res.status(403).json({
        error: 'Accès refusé : Rôle invalide pour cet endpoint.',
        message: 'Cette tentative d\'accès a été enregistrée et l\'administrateur en a été informé.'
      });
    }

    const schema = z.object({ contentType: z.string().min(1) });
    const { contentType } = schema.parse(req.body);

    // Accept only common image types
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowed.has(contentType)) return res.status(400).json({ error: 'Unsupported content type' });

    // Debug basic env state for S3
    // eslint-disable-next-line no-console
    secureLogger.debug('PROFILE_UPLOAD_URL_S3_CONFIG', {
      endpoint: process.env.S3_ENDPOINT,
      bucket: process.env.S3_BUCKET,
      hasKey: Boolean(process.env.S3_ACCESS_KEY_ID),
    });
    await ensureBucket();
    const ext = mimeExtension(contentType) || 'bin';
    const key = `users/${userId}/${crypto.randomUUID()}.${ext}`;
    const PRESIGN_TTL = 180;
    const uploadUrl = await presignPutObject(key, contentType, PRESIGN_TTL);
    await registerPendingUpload(key, userId, PRESIGN_TTL);
    // fileUrl non retourné ici — calculé côté serveur après finalize réussi uniquement
    return res.json({ uploadUrl, key });
  } catch (err: any) {
    // eslint-disable-next-line no-console
    secureLogger.error('PROFILE_UPLOAD_URL_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    if (err?.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: err.errors });
    }
    return res.status(500).json({ error: 'Internal error' });
  }
});

// Finalize photo upload — valide le contenu réel via magic bytes puis enregistre photoUrl
profileRouter.post('/photo/finalize', finalizeRateLimiter, async (req, res) => { // authz-guard-ok: inline role guard; non-RIDER rejected inside handler via user.role check
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!user || user.role !== 'RIDER') {
      return res.status(403).json({ error: 'Unauthorized role' });
    }

    const bodySchema = z.object({
      key: z.string().min(1).max(200).regex(
        /^users\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpeg|jpg|png|webp)$/,
        'Invalid key format',
      ),
    });
    let key: string;
    try {
      ({ key } = bodySchema.parse(req.body));
    } catch {
      return res.status(400).json({ error: 'Invalid key format' });
    }

    // Vérification précoce : la clé appartient bien à cet userId
    if (!key.startsWith(`users/${userId}/`)) {
      secureLogger.warn('UPLOAD_FINALIZE_KEY_NOT_OWNED', { userId });
      return res.status(403).json({ error: 'Key does not belong to this user' });
    }

    // Claim atomique Redis — usage unique, anti-TOCTOU
    const claim = await claimUploadToken(key, userId);
    if (claim === 'no_redis') {
      secureLogger.error('UPLOAD_FINALIZE_NO_REDIS', { userId });
      return res.status(503).json({ error: 'Service temporarily unavailable' });
    }
    if (claim === 'not_found') {
      return res.status(410).json({ error: 'Upload token expired or not found' });
    }
    if (claim === 'wrong_user') {
      secureLogger.warn('UPLOAD_FINALIZE_WRONG_USER', { userId });
      return res.status(403).json({ error: 'Unauthorized' });
    }
    if (claim === 'already_used') {
      return res.status(409).json({ error: 'Upload already finalized' });
    }

    // Lecture partielle S3 : 12 premiers octets réels
    const firstBytes = await getObjectFirstBytes(key);
    if (!firstBytes) {
      await deleteObject(key);
      secureLogger.warn('UPLOAD_FINALIZE_OBJECT_MISSING_OR_OVERSIZED', { userId });
      return res.status(422).json({ error: 'Upload not found or exceeds size limit' });
    }

    // Validation magic bytes — jamais le Content-Type déclaré par le client
    const detectedMime = detectMagicBytes(firstBytes);
    if (!detectedMime) {
      await deleteObject(key);
      secureLogger.warn('UPLOAD_FINALIZE_INVALID_CONTENT', {
        userId,
        firstBytesHex: firstBytes.slice(0, 8).toString('hex'),
      });
      return res.status(422).json({ error: 'File content does not match an allowed image format' });
    }

    // Normalisation : orientation appliquée, métadonnées retirées, objet réécrit.
    const sanitized = await sanitizeStoredImage(key, detectedMime);
    if (sanitized !== 'ok') {
      await deleteObject(key);
      secureLogger.warn('UPLOAD_FINALIZE_SANITIZE_FAILED', { userId, result: sanitized });
      return sanitized === 'write_failed'
        ? res.status(503).json({ error: 'Service temporarily unavailable' })
        : res.status(422).json({ error: 'File content does not match an allowed image format' });
    }

    // URL finale construite côté serveur — jamais fournie par le client
    const photoUrl = publicUrlForKey(key);
    if (!photoUrl) {
      return res.status(500).json({ error: 'Storage configuration error' });
    }

    // Mise à jour DB — photoUrl devient officielle uniquement ici
    await prisma.riderProfile.upsert({
      where: { userId },
      create: { userId, photoUrl },
      update: { photoUrl },
    });

    if (cacheService.isAvailable()) {
      await cacheService.del(`profile:${userId}`);
    }

    secureLogger.info('UPLOAD_FINALIZE_SUCCESS', { userId, detectedMime });
    return res.json({ hasPhoto: true, photoEndpoint: `/media/users/${userId}/photo` });
  } catch (err: any) {
    secureLogger.error('UPLOAD_FINALIZE_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    return res.status(500).json({ error: 'Internal error' });
  }
});

// GDPR Data Export endpoint (Article 20 - Right to data portability)
profileRouter.get('/export', exportRateLimiter, async (req, res) => { // authz-guard-ok: GDPR Art.20 portability endpoint; any authenticated user exports their own data, role-neutral by design
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Extract IP for audit logging
    const ip = getClientIp(req) ?? undefined;

    // Generate export data
    const exportData = await gdprExportService.exportUserData(userId, ip);

    // Set appropriate headers for JSON download
    const filename = `blobinfini-data-export-${new Date().toISOString().split('T')[0]}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    // Send the data
    return res.json(exportData);
  } catch (err: any) {
    // eslint-disable-next-line no-console
    secureLogger.error('PROFILE_GDPR_EXPORT_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    return res.status(500).json({ error: 'Erreur lors de l\'export de vos données' });
  }
});

// GDPR Account Deletion - Request deletion with 30-day grace period
profileRouter.post('/delete-account', requireRiderRole, async (req, res) => {
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Check if account is already marked for deletion
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true, email: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.deletedAt) {
      return res.status(400).json({
        error: 'Account already scheduled for deletion',
        deletedAt: user.deletedAt,
        deletionDate: new Date(user.deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000),
      });
    }

    // Mark account for deletion
    const now = new Date();
    const deletionDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id: userId },
      data: { deletedAt: now },
    });

    // Log the deletion request for audit
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'ACCOUNT_DELETION_REQUESTED',
        resource: 'User',
        metadata: {
          requestedAt: now.toISOString(),
          scheduledDeletionDate: deletionDate.toISOString(),
          email: user.email,
        },
        ip: hashIpHmacSafe(getClientIp(req)),
      },
    });

    await sendAccountDeletionEmail(user.email, deletionDate, 'RIDER');

    return res.json({
      message: 'Demande de suppression enregistrée',
      deletedAt: now,
      deletionDate,
      daysRemaining: 30,
    });
  } catch (err: any) {
    secureLogger.error('PROFILE_ACCOUNT_DELETION_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    return res.status(500).json({ error: 'Erreur lors de la demande de suppression' });
  }
});

// GDPR Account Deletion - Cancel deletion request
profileRouter.post('/cancel-deletion', requireRiderRole, async (req, res) => {
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true, email: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!user.deletedAt) {
      return res.status(400).json({ error: 'No deletion request to cancel' });
    }

    // Check if still within grace period (30 days)
    const now = new Date();
    const daysSinceDeletion = Math.floor((now.getTime() - user.deletedAt.getTime()) / (1000 * 60 * 60 * 24));

    if (daysSinceDeletion >= 30) {
      return res.status(400).json({
        error: 'Grace period expired - account cannot be recovered',
      });
    }

    // Cancel deletion
    await prisma.user.update({
      where: { id: userId },
      data: { deletedAt: null },
    });

    // Log the cancellation
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'ACCOUNT_DELETION_CANCELLED',
        resource: 'User',
        metadata: {
          cancelledAt: now.toISOString(),
          originalDeletionRequest: user.deletedAt.toISOString(),
          daysBeforeCancellation: daysSinceDeletion,
        },
        ip: hashIpHmacSafe(getClientIp(req)),
      },
    });

    await sendAccountDeletionCancelledEmail(user.email, 'RIDER');

    return res.json({
      message: 'Suppression annulée - votre compte est réactivé',
      cancelledAt: now,
    });
  } catch (err: any) {
    secureLogger.error('PROFILE_CANCEL_DELETION_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    return res.status(500).json({ error: 'Erreur lors de l\'annulation' });
  }
});

// GDPR Account Deletion - Check deletion status
profileRouter.get('/deletion-status', requireRiderRole, async (req, res) => {
  try {
    const userId = (req as any).user?.id as string | undefined;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!user.deletedAt) {
      return res.json({ scheduled: false });
    }

    const now = new Date();
    const deletionDate = new Date(user.deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const daysRemaining = Math.max(0, Math.ceil((deletionDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

    return res.json({
      scheduled: true,
      deletedAt: user.deletedAt,
      deletionDate,
      daysRemaining,
      canCancel: daysRemaining > 0,
    });
  } catch (err: any) {
    secureLogger.error('PROFILE_DELETION_STATUS_ERROR', {
      error: err instanceof Error ? err.message : String(err),
    });
    return res.status(500).json({ error: 'Erreur lors de la récupération du statut' });
  }
});

// Notification Preferences - Validation schema
const notificationPreferencesSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  notifyMessages: z.boolean().optional(),
  notifyMatches: z.boolean().optional(),
  notifyInvitations: z.boolean().optional(),
  notifyLessonRequests: z.boolean().optional(),
  notifyProMessages: z.boolean().optional(),
  notifyForSurf: z.boolean().optional(),
  notifyForKitesurf: z.boolean().optional(),
  emailDigestFrequency: z.enum(['NEVER', 'DAILY', 'WEEKLY']).optional(),
}).strict();

const notificationPreferencesSelect = {
  inAppEnabled: true,
  pushEnabled: true,
  emailEnabled: true,
  notifyMessages: true,
  notifyMatches: true,
  notifyInvitations: true,
  notifyLessonRequests: true,
  notifyProMessages: true,
  notifyForSurf: true,
  notifyForKitesurf: true,
  emailDigestFrequency: true,
} as const;

const defaultNotificationPreferences = {
  inAppEnabled: true,
  pushEnabled: true,
  emailEnabled: false,
  notifyMessages: true,
  notifyMatches: true,
  notifyInvitations: true,
  notifyLessonRequests: true,
  notifyProMessages: true,
  notifyForSurf: true,
  notifyForKitesurf: true,
  emailDigestFrequency: 'NEVER',
} as const;

type AuthenticatedProfileRequest = Request & { user?: { id?: string } };

function safeNotificationPreferenceErrorMeta(error: unknown): { errorName?: string; errorCode?: string } {
  const record = error && typeof error === 'object'
    ? error as { name?: unknown; code?: unknown }
    : null;
  return {
    ...(typeof record?.name === 'string' ? { errorName: record.name } : {}),
    ...(typeof record?.code === 'string' ? { errorCode: record.code } : {}),
  };
}

// Get notification preferences (works for both RIDER and PRO)
profileRouter.get('/notifications', async (req, res) => {
  try {
    const userId = (req as AuthenticatedProfileRequest).user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Get user role
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        notificationPreferences: { select: notificationPreferencesSelect },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Une lecture reste sans effet de bord. L'absence de ligne signifie les
    // valeurs par défaut du schéma ; le premier PUT matérialisera la ligne.
    const preferences = user.notificationPreferences ?? defaultNotificationPreferences;

    // Filter preferences based on role
    const basePreferences = {
      inAppEnabled: preferences.inAppEnabled,
      pushEnabled: preferences.pushEnabled,
      emailEnabled: preferences.emailEnabled,
      emailDigestFrequency: preferences.emailDigestFrequency,
    };

    // RIDER-specific preferences
    const riderPreferences = user.role === 'RIDER' ? {
      notifyMessages: preferences.notifyMessages,
      notifyMatches: preferences.notifyMatches,
      notifyInvitations: preferences.notifyInvitations,
    } : {};

    // PRO-specific preferences
    const proPreferences = user.role === 'PRO' ? {
      notifyLessonRequests: preferences.notifyLessonRequests,
      notifyProMessages: preferences.notifyProMessages,
      notifyForSurf: preferences.notifyForSurf,
      notifyForKitesurf: preferences.notifyForKitesurf,
    } : {};

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      role: user.role,
      preferences: {
        ...basePreferences,
        ...riderPreferences,
        ...proPreferences,
      },
    });
  } catch (err: unknown) {
    secureLogger.error(
      'PROFILE_GET_NOTIFICATION_PREFERENCES_ERROR',
      safeNotificationPreferenceErrorMeta(err),
    );
    return res.status(500).json({ error: 'Erreur lors de la récupération des préférences' });
  }
});

// Update notification preferences (works for both RIDER and PRO)
profileRouter.put('/notifications', validate(notificationPreferencesSchema), async (req, res) => { // authz-guard-ok: role-agnostic preferences; RIDER+PRO valid, role-based field filtering enforced inside handler
  try {
    const userId = (req as AuthenticatedProfileRequest).user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // Get user role to filter allowed preferences
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const body = req.body as z.infer<typeof notificationPreferencesSchema>;

    // Filter body based on role to prevent unauthorized preference updates
    const allowedFields: z.infer<typeof notificationPreferencesSchema> = {};
    if (body.inAppEnabled !== undefined) allowedFields.inAppEnabled = body.inAppEnabled;
    if (body.pushEnabled !== undefined) allowedFields.pushEnabled = body.pushEnabled;
    if (body.emailEnabled !== undefined) allowedFields.emailEnabled = body.emailEnabled;
    if (body.emailDigestFrequency !== undefined) {
      allowedFields.emailDigestFrequency = body.emailDigestFrequency;
    }

    // RIDER-only fields
    if (user.role === 'RIDER') {
      if (body.notifyMessages !== undefined) allowedFields.notifyMessages = body.notifyMessages;
      if (body.notifyMatches !== undefined) allowedFields.notifyMatches = body.notifyMatches;
      if (body.notifyInvitations !== undefined) allowedFields.notifyInvitations = body.notifyInvitations;
    }

    // PRO-only fields
    if (user.role === 'PRO') {
      if (body.notifyLessonRequests !== undefined) allowedFields.notifyLessonRequests = body.notifyLessonRequests;
      if (body.notifyProMessages !== undefined) allowedFields.notifyProMessages = body.notifyProMessages;
      if (body.notifyForSurf !== undefined) allowedFields.notifyForSurf = body.notifyForSurf;
      if (body.notifyForKitesurf !== undefined) allowedFields.notifyForKitesurf = body.notifyForKitesurf;
    }

    // Upsert preferences with filtered fields
    const preferences = await prisma.notificationPreferences.upsert({
      where: { userId },
      create: { userId, ...allowedFields },
      update: { ...allowedFields },
      select: notificationPreferencesSelect,
    });

    // Return only role-appropriate preferences
    const basePreferences = {
      inAppEnabled: preferences.inAppEnabled,
      pushEnabled: preferences.pushEnabled,
      emailEnabled: preferences.emailEnabled,
      emailDigestFrequency: preferences.emailDigestFrequency,
    };

    const riderPreferences = user.role === 'RIDER' ? {
      notifyMessages: preferences.notifyMessages,
      notifyMatches: preferences.notifyMatches,
      notifyInvitations: preferences.notifyInvitations,
    } : {};

    const proPreferences = user.role === 'PRO' ? {
      notifyLessonRequests: preferences.notifyLessonRequests,
      notifyProMessages: preferences.notifyProMessages,
      notifyForSurf: preferences.notifyForSurf,
      notifyForKitesurf: preferences.notifyForKitesurf,
    } : {};

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      ok: true,
      preferences: {
        ...basePreferences,
        ...riderPreferences,
        ...proPreferences,
      },
    });
  } catch (err: unknown) {
    secureLogger.error(
      'PROFILE_UPDATE_NOTIFICATION_PREFERENCES_ERROR',
      safeNotificationPreferenceErrorMeta(err),
    );
    return res.status(500).json({ error: 'Erreur lors de la mise à jour des préférences' });
  }
});
