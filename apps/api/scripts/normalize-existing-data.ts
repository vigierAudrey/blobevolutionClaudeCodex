/**
 * Mise en conformité des données existantes avec les règles actuelles :
 *  - positions : profil rider et dernière recherche à 2 décimales, lieu de cours à 3
 *    (voir src/lib/location-precision.ts) ;
 *  - photos : réencodage sans métadonnées, orientation appliquée
 *    (voir src/lib/image-sanitize.ts).
 *
 * Par défaut : SIMULATION (aucune écriture). Rien n'est modifié sans --execute.
 *
 * Usage (dans le conteneur api, dossier de sauvegarde monté en volume) :
 *   tsx scripts/normalize-existing-data.ts --scope=locations|photos|all
 *   tsx scripts/normalize-existing-data.ts --scope=all --execute --backup-dir=/backup
 *   tsx scripts/normalize-existing-data.ts --rollback=/backup/<run>/manifest.json [--execute]
 *
 * Garanties :
 *  - --execute exige --backup-dir ; la sauvegarde est écrite et relue AVANT toute modification ;
 *  - positions : UPDATE conditionnel (valeur actuelle = valeur sauvegardée), updatedAt inchangé ;
 *  - photos : traitées une par une ; original sauvegardé sur disque et inscrit au journal
 *    (photos.jsonl) AVANT réécriture, et seulement si l'objet n'a pas changé depuis l'analyse ;
 *  - rollback : ne restaure que les éléments encore dans l'état produit par ce script ;
 *  - la sortie ne contient que des compteurs (ni coordonnées, ni e-mails, ni clés).
 *
 * ⚠️ La sauvegarde contient des positions fines et des photos avec métadonnées :
 *    dossier en 700 / fichiers en 600, à supprimer dès la validation terminée.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { clientPrisma as prisma } from '@blobinfini/database';
import {
  coarsenOptionalCoordinate,
  LESSON_SPOT_DECIMALS,
  PROFILE_LOCATION_DECIMALS,
} from '../src/lib/location-precision';
import { sanitizeImageBuffer } from '../src/lib/image-sanitize';
import { detectMagicBytes } from '../src/lib/magic-bytes';
import { getObjectBuffer, putObjectBuffer, storageKeyFromPublicUrl } from '../src/lib/s3';

// ─── Arguments ───────────────────────────────────────────────────────────────

type Scope = 'locations' | 'photos' | 'all';

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

const EXECUTE = process.argv.includes('--execute');
const SCOPE = (arg('scope') ?? 'all') as Scope;
const BACKUP_DIR = arg('backup-dir');
const ROLLBACK_MANIFEST = arg('rollback');

const STORAGE_KEY_PATTERN =
  /^(users|pros)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpeg|jpg|png|webp)$/;

// ─── Types de sauvegarde ─────────────────────────────────────────────────────

type Coords = Record<string, number | null>;

type LocationChange = {
  table: 'RiderProfile' | 'LastSearch';
  /** RiderProfile.id ou LastSearch.userId */
  id: string;
  before: Coords;
  after: Coords;
};

type PhotoChange = {
  key: string;
  mime: string;
  backupFile: string;
  sha256Before: string;
  sha256After: string;
};

type Manifest = {
  version: 1;
  createdAt: string;
  scope: Scope;
  locations: LocationChange[];
  /** Journal des photos (une ligne JSON par photo), relatif au dossier du manifeste */
  photosJournal: string;
};

function readPhotoJournal(runDir: string, manifest: Manifest): PhotoChange[] {
  const file = path.join(runDir, manifest.photosJournal);
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as PhotoChange);
}

const sha256 = (buf: Buffer) => crypto.createHash('sha256').update(buf).digest('hex');

// ─── Positions ───────────────────────────────────────────────────────────────

async function planLocations(): Promise<LocationChange[]> {
  const changes: LocationChange[] = [];

  const riders = await prisma.riderProfile.findMany({
    where: {
      OR: [{ lat: { not: null } }, { lng: { not: null } }, { lessonLat: { not: null } }, { lessonLng: { not: null } }],
    },
    select: { id: true, lat: true, lng: true, lessonLat: true, lessonLng: true },
  });
  for (const r of riders) {
    const before: Coords = { lat: r.lat, lng: r.lng, lessonLat: r.lessonLat, lessonLng: r.lessonLng };
    const after: Coords = {
      lat: coarsenOptionalCoordinate(r.lat, PROFILE_LOCATION_DECIMALS),
      lng: coarsenOptionalCoordinate(r.lng, PROFILE_LOCATION_DECIMALS),
      lessonLat: coarsenOptionalCoordinate(r.lessonLat, LESSON_SPOT_DECIMALS),
      lessonLng: coarsenOptionalCoordinate(r.lessonLng, LESSON_SPOT_DECIMALS),
    };
    if (Object.keys(before).some((k) => before[k] !== after[k])) {
      changes.push({ table: 'RiderProfile', id: r.id, before, after });
    }
  }

  const searches = await prisma.lastSearch.findMany({
    where: { OR: [{ lat: { not: null } }, { lng: { not: null } }] },
    select: { userId: true, lat: true, lng: true },
  });
  for (const s of searches) {
    const before: Coords = { lat: s.lat, lng: s.lng };
    const after: Coords = {
      lat: coarsenOptionalCoordinate(s.lat, PROFILE_LOCATION_DECIMALS),
      lng: coarsenOptionalCoordinate(s.lng, PROFILE_LOCATION_DECIMALS),
    };
    if (before.lat !== after.lat || before.lng !== after.lng) {
      changes.push({ table: 'LastSearch', id: s.userId, before, after });
    }
  }

  return changes;
}

/**
 * UPDATE conditionnel : n'écrit que si la ligne contient encore `from`.
 * SQL brut pour ne pas modifier updatedAt (aucune activité utilisateur simulée).
 */
async function applyLocation(change: LocationChange, from: Coords, to: Coords): Promise<boolean> {
  if (change.table === 'RiderProfile') {
    const n = await prisma.$executeRaw`
      UPDATE "RiderProfile"
      SET "lat" = ${to.lat}, "lng" = ${to.lng}, "lessonLat" = ${to.lessonLat}, "lessonLng" = ${to.lessonLng}
      WHERE "id" = ${change.id}
        AND "lat" IS NOT DISTINCT FROM ${from.lat}
        AND "lng" IS NOT DISTINCT FROM ${from.lng}
        AND "lessonLat" IS NOT DISTINCT FROM ${from.lessonLat}
        AND "lessonLng" IS NOT DISTINCT FROM ${from.lessonLng}
    `;
    return n === 1;
  }
  const n = await prisma.$executeRaw`
    UPDATE "LastSearch"
    SET "lat" = ${to.lat}, "lng" = ${to.lng}
    WHERE "userId" = ${change.id}
      AND "lat" IS NOT DISTINCT FROM ${from.lat}
      AND "lng" IS NOT DISTINCT FROM ${from.lng}
  `;
  return n === 1;
}

// ─── Photos ──────────────────────────────────────────────────────────────────

type PhotoCandidate = { key: string; mime: 'image/jpeg' | 'image/png' | 'image/webp' };

async function planPhotos(stats: Record<string, number>): Promise<PhotoCandidate[]> {
  const [riders, pros] = await Promise.all([
    prisma.riderProfile.findMany({ where: { photoUrl: { not: null } }, select: { photoUrl: true } }),
    prisma.proProfile.findMany({ where: { photoUrl: { not: null } }, select: { photoUrl: true } }),
  ]);

  const keys = new Set<string>();
  for (const { photoUrl } of [...riders, ...pros]) {
    const key = photoUrl ? storageKeyFromPublicUrl(photoUrl) : null;
    if (key && STORAGE_KEY_PATTERN.test(key)) keys.add(key);
    else stats.photosIgnoredUnknownKey += 1;
  }

  const candidates: PhotoCandidate[] = [];
  for (const key of keys) {
    const original = await getObjectBuffer(key);
    if (!original) {
      stats.photosMissing += 1;
      continue;
    }
    const mime = detectMagicBytes(original);
    if (!mime) {
      stats.photosUnreadable += 1;
      continue;
    }
    let meta: sharp.Metadata;
    try {
      meta = await sharp(original).metadata();
    } catch {
      stats.photosUnreadable += 1;
      continue;
    }
    const hasMetadata = Boolean(meta.exif || meta.xmp || meta.iptc || (meta.orientation && meta.orientation !== 1));
    if (!hasMetadata) {
      stats.photosAlreadyClean += 1;
      continue;
    }
    candidates.push({ key, mime });
  }
  return candidates;
}

// ─── Sauvegarde ──────────────────────────────────────────────────────────────

function prepareBackupDir(): string {
  if (!BACKUP_DIR) throw new Error('--execute exige --backup-dir=<dossier hors du conteneur>');
  const runDir = path.join(BACKUP_DIR, `normalize-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(path.join(runDir, 'photos'), { recursive: true, mode: 0o700 });
  fs.chmodSync(runDir, 0o700);
  return runDir;
}

function writePrivate(file: string, data: Buffer | string) {
  fs.writeFileSync(file, data, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

// ─── Modes ───────────────────────────────────────────────────────────────────

async function run() {
  if (!['locations', 'photos', 'all'].includes(SCOPE)) throw new Error(`--scope invalide : ${SCOPE}`);
  if (EXECUTE && !BACKUP_DIR) throw new Error('--execute exige --backup-dir=<dossier hors du conteneur>');
  const stats: Record<string, number> = {
    locationsToChange: 0,
    locationsApplied: 0,
    locationsSkippedChanged: 0,
    photosToChange: 0,
    photosApplied: 0,
    photosSkippedChanged: 0,
    photosFailed: 0,
    photosAlreadyClean: 0,
    photosMissing: 0,
    photosUnreadable: 0,
    photosIgnoredUnknownKey: 0,
  };

  const doLocations = SCOPE === 'locations' || SCOPE === 'all';
  const doPhotos = SCOPE === 'photos' || SCOPE === 'all';

  const locationChanges = doLocations ? await planLocations() : [];
  const photoCandidates = doPhotos ? await planPhotos(stats) : [];
  stats.locationsToChange = locationChanges.length;
  stats.photosToChange = photoCandidates.length;

  if (!EXECUTE) {
    console.log('MODE SIMULATION — aucune écriture.');
    console.log(JSON.stringify(stats, null, 2));
    console.log('Pour appliquer : ajouter --execute --backup-dir=<dossier>.');
    return;
  }

  // 1. Sauvegarde des positions (et du manifeste) AVANT toute modification
  const runDir = prepareBackupDir();
  const manifest: Manifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    scope: SCOPE,
    locations: locationChanges,
    photosJournal: 'photos.jsonl',
  };
  const manifestPath = path.join(runDir, 'manifest.json');
  writePrivate(manifestPath, JSON.stringify(manifest));
  writePrivate(path.join(runDir, manifest.photosJournal), '');
  const reread = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Manifest;
  if (reread.locations.length !== manifest.locations.length) {
    throw new Error('Sauvegarde incomplète — arrêt sans modification');
  }
  console.log(`Sauvegarde écrite et vérifiée : ${manifestPath}`);

  // 2. Positions
  for (const change of manifest.locations) {
    if (await applyLocation(change, change.before, change.after)) stats.locationsApplied += 1;
    else stats.locationsSkippedChanged += 1;
  }

  // 3. Photos, une par une : lecture → sauvegarde vérifiée → journal → réécriture
  for (const c of photoCandidates) {
    const original = await getObjectBuffer(c.key);
    if (!original) {
      stats.photosSkippedChanged += 1;
      continue;
    }
    let cleaned: Buffer;
    try {
      cleaned = await sanitizeImageBuffer(original, c.mime);
    } catch {
      stats.photosFailed += 1;
      continue;
    }
    const entry: PhotoChange = {
      key: c.key,
      mime: c.mime,
      backupFile: `photos/${sha256(Buffer.from(c.key)).slice(0, 32)}.bin`,
      sha256Before: sha256(original),
      sha256After: sha256(cleaned),
    };
    const backupPath = path.join(runDir, entry.backupFile);
    writePrivate(backupPath, original);
    if (sha256(fs.readFileSync(backupPath)) !== entry.sha256Before) {
      throw new Error('Sauvegarde photo illisible — arrêt');
    }
    fs.appendFileSync(path.join(runDir, manifest.photosJournal), JSON.stringify(entry) + '\n');

    // L'objet ne doit pas avoir changé entre la lecture et l'écriture
    const current = await getObjectBuffer(c.key);
    if (!current || sha256(current) !== entry.sha256Before) {
      stats.photosSkippedChanged += 1;
      continue;
    }
    if (await putObjectBuffer(c.key, cleaned, c.mime)) stats.photosApplied += 1;
    else stats.photosFailed += 1;
  }

  console.log(JSON.stringify(stats, null, 2));
  console.log('Retour arrière possible avec : --rollback=' + manifestPath + ' --execute');
}

async function rollback(manifestPath: string) {
  const runDir = path.dirname(manifestPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Manifest;
  if (manifest.version !== 1) throw new Error('Manifeste inconnu');

  const photos = readPhotoJournal(runDir, manifest);
  const stats = {
    locationsToRestore: manifest.locations.length,
    locationsRestored: 0,
    locationsSkippedChanged: 0,
    photosToRestore: photos.length,
    photosRestored: 0,
    photosSkippedChanged: 0,
    photosFailed: 0,
  };

  if (!EXECUTE) {
    for (const p of photos) {
      const backup = fs.readFileSync(path.join(runDir, p.backupFile));
      if (sha256(backup) !== p.sha256Before) throw new Error('Fichier de sauvegarde altéré');
    }
    console.log('MODE SIMULATION (rollback) — aucune écriture. Sauvegarde vérifiée.');
    console.log(JSON.stringify(stats, null, 2));
    console.log('Pour restaurer : ajouter --execute.');
    return;
  }

  for (const change of manifest.locations) {
    // Restaure seulement si la ligne est encore dans l'état produit par le script
    if (await applyLocation(change, change.after, change.before)) stats.locationsRestored += 1;
    else stats.locationsSkippedChanged += 1;
  }

  for (const p of photos) {
    const backup = fs.readFileSync(path.join(runDir, p.backupFile));
    if (sha256(backup) !== p.sha256Before) {
      stats.photosFailed += 1;
      continue;
    }
    const current = await getObjectBuffer(p.key);
    if (!current || sha256(current) !== p.sha256After) {
      stats.photosSkippedChanged += 1;
      continue;
    }
    if (await putObjectBuffer(p.key, backup, p.mime)) stats.photosRestored += 1;
    else stats.photosFailed += 1;
  }

  console.log(JSON.stringify(stats, null, 2));
}

(ROLLBACK_MANIFEST ? rollback(ROLLBACK_MANIFEST) : run())
  .catch((err) => {
    console.error('Échec :', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
