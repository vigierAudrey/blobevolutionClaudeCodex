/**
 * Scénarios de matching avec des profils fictifs (base de test) :
 * peu de riders, aucun résultat, niveaux, dates, rayon, blocages, pagination.
 */
import { createApp } from '../../../index';
import { clientPrisma as prisma, Role } from '@blobinfini/database';
import { getAccessToken, TestSession } from '../../../tests/helpers/auth';
import { resetDb } from '../../../test-utils/resetDb';

// Lacanau-Océan
const ORIGIN = { lat: 45.0, lng: -1.2 };
const KM_PER_DEG_LAT = 111.32;

/** Point situé à `km` kilomètres au nord de l'origine. */
const north = (km: number) => ({ lat: ORIGIN.lat + km / KM_PER_DEG_LAT, lng: ORIGIN.lng });

let seq = 0;

async function createRider(opts: {
  name: string;
  at?: { lat: number; lng: number };
  sport?: 'surf' | 'kitesurf';
  level?: 'beginner' | 'intermediate' | 'advanced';
  lastSearchDate?: Date | null | 'none';
  /** Rayon du profil (défaut 20 km). */
  radiusKm?: number;
  /** Rayon de la dernière recherche (crée une LastSearch si absente). */
  lastSearchRadiusKm?: number;
  /** Dernière activité il y a N jours (date de la dernière recherche). */
  activeDaysAgo?: number;
  deletedAt?: Date | null;
}) {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      email: `scenario-${seq}-${Date.now()}@test.com`,
      password: 'x',
      role: Role.RIDER,
      emailVerified: true,
      deletedAt: opts.deletedAt ?? null,
    },
  });
  const at = opts.at ?? north(1);
  const profile = await prisma.riderProfile.create({
    data: {
      userId: user.id,
      displayName: opts.name,
      lat: at.lat,
      lng: at.lng,
      ...(opts.radiusKm !== undefined ? { maxDistanceKm: opts.radiusKm } : {}),
    },
  });
  await prisma.riderDiscipline.create({
    data: { profileId: profile.id, sport: opts.sport ?? 'surf', level: opts.level ?? 'beginner' },
  });
  const wantsLastSearch =
    (opts.lastSearchDate !== undefined && opts.lastSearchDate !== 'none') ||
    opts.lastSearchRadiusKm !== undefined ||
    opts.activeDaysAgo !== undefined;
  if (wantsLastSearch) {
    await prisma.lastSearch.create({
      data: {
        userId: user.id,
        sport: opts.sport ?? 'surf',
        level: opts.level ?? 'beginner',
        lat: at.lat,
        lng: at.lng,
        date: opts.lastSearchDate === 'none' ? null : (opts.lastSearchDate ?? null),
        distanceKm: opts.lastSearchRadiusKm ?? null,
      },
    });
    if (opts.activeDaysAgo !== undefined) {
      const when = new Date(Date.now() - opts.activeDaysAgo * 24 * 3600 * 1000);
      await prisma.$executeRaw`UPDATE "LastSearch" SET "updatedAt" = ${when} WHERE "userId" = ${user.id}`;
    }
  }
  return { user, profile };
}

describe('Matching : scénarios avec profils fictifs', () => {
  const app = createApp();
  let searcher: TestSession;
  let searcherId = '';

  const search = (body: Record<string, unknown>) =>
    searcher.post('/matching/search').send({
      sport: 'surf',
      level: 'beginner',
      date: 'anytime',
      location: ORIGIN,
      distanceKm: 10,
      ...body,
    });

  const names = (res: { body: { results: Array<{ displayName: string | null }> } }) =>
    res.body.results.map((r) => r.displayName);

  beforeEach(async () => {
    await resetDb();
    const auth = await getAccessToken({ app, email: `scenario-searcher-${Date.now()}@test.com`, role: Role.RIDER });
    searcher = auth.session;
    searcherId = auth.userId;
    await prisma.riderProfile.upsert({
      where: { userId: searcherId },
      create: { userId: searcherId, lat: ORIGIN.lat, lng: ORIGIN.lng },
      update: { lat: ORIGIN.lat, lng: ORIGIN.lng },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('peu de riders : un seul rider proche → 1 résultat, pas de page suivante', async () => {
    await createRider({ name: 'Seul' });
    const res = await search({}).expect(200);
    expect(names(res)).toEqual(['Seul']);
    expect(res.body.hasMore).toBe(false);
    expect(res.body.nextCursor).toBeNull();
  });

  it('aucun résultat : autre sport, ou trop loin → liste vide sans erreur', async () => {
    await createRider({ name: 'Kite', sport: 'kitesurf' });
    await createRider({ name: 'Loin', at: north(30) });
    const res = await search({}).expect(200);
    expect(res.body.results).toEqual([]);
    expect(res.body.hasMore).toBe(false);
  });

  it('niveaux : le niveau demandé et ses voisins ; « anytime » les accepte tous', async () => {
    await createRider({ name: 'Débutant', level: 'beginner' });
    await createRider({ name: 'Intermédiaire', level: 'intermediate' });
    await createRider({ name: 'Confirmé', level: 'advanced' });
    const sorted = async (level: string) => names(await search({ level }).expect(200)).sort();
    expect(await sorted('beginner')).toEqual(['Débutant', 'Intermédiaire']);
    expect(await sorted('advanced')).toEqual(['Confirmé', 'Intermédiaire']);
    expect(await sorted('intermediate')).toEqual(['Confirmé', 'Débutant', 'Intermédiaire']);
    expect((await search({ level: 'anytime' }).expect(200)).body.results).toHaveLength(3);
    // Le niveau réel du rider reste affiché.
    const res = await search({ level: 'beginner' }).expect(200);
    const levelOf = Object.fromEntries(res.body.results.map((r: { displayName: string; level: string }) => [r.displayName, r.level]));
    expect(levelOf).toEqual({ Débutant: 'beginner', Intermédiaire: 'intermediate' });
  });

  it("rayon réciproque : un rider dont le rayon ne m'atteint pas ne ressort pas", async () => {
    await createRider({ name: 'RayonProfilCourt', at: north(8), radiusKm: 5 });
    await createRider({ name: 'RayonProfilLarge', at: north(8), radiusKm: 15 });
    await createRider({ name: 'RechercheCourte', at: north(8), radiusKm: 50, lastSearchRadiusKm: 5 });
    await createRider({ name: 'RechercheLarge', at: north(8), radiusKm: 5, lastSearchRadiusKm: 15 });
    const found = names(await search({ distanceKm: 10 }).expect(200)).sort();
    expect(found).toEqual(['RayonProfilLarge', 'RechercheLarge']);
  });

  it('à distance égale, les riders actifs récemment passent devant', async () => {
    await createRider({ name: 'Ancien', activeDaysAgo: 90 });
    await createRider({ name: 'CeMois', activeDaysAgo: 20 });
    await createRider({ name: 'CetteSemaine', activeDaysAgo: 2 });
    await createRider({ name: 'PlusProcheMaisAncien', at: north(0.2), activeDaysAgo: 90 });
    const found = names(await search({}).expect(200));
    // La distance reste le premier critère (0,2 km → 1 km, les autres à 1 km aussi) :
    // à kilomètre égal, l'ordre suit l'activité.
    expect(found.indexOf('CetteSemaine')).toBeLessThan(found.indexOf('CeMois'));
    expect(found.indexOf('CeMois')).toBeLessThan(found.indexOf('Ancien'));
    expect(found.indexOf('CeMois')).toBeLessThan(found.indexOf('PlusProcheMaisAncien'));
  });

  it("la distance reste prioritaire sur l'activité", async () => {
    await createRider({ name: 'LoinActif', at: north(6), activeDaysAgo: 0 });
    await createRider({ name: 'PrèsAncien', at: north(2), activeDaysAgo: 90 });
    expect(names(await search({}).expect(200))).toEqual(['PrèsAncien', 'LoinActif']);
  });

  it('dates : même jour ou sans date → oui ; autre jour à venir → non', async () => {
    const day = '2027-07-14';
    await createRider({ name: 'MêmeJour', lastSearchDate: new Date(`${day}T00:00:00Z`) });
    await createRider({ name: 'SansDate', lastSearchDate: null });
    await createRider({ name: 'JamaisCherché', lastSearchDate: 'none' });
    await createRider({ name: 'AutreJour', lastSearchDate: new Date('2027-07-20T00:00:00Z') });
    const found = names(await search({ date: day }).expect(200)).sort();
    expect(found).toEqual(['JamaisCherché', 'MêmeJour', 'SansDate']);
  });

  it('rayon : 9,6 km dedans, 10,4 km dehors ; bornes 1 et 500 km, 0 et 501 refusés', async () => {
    await createRider({ name: 'Dedans', at: north(9.6) });
    await createRider({ name: 'Dehors', at: north(10.4) });
    const res = await search({ distanceKm: 10 }).expect(200);
    expect(names(res)).toEqual(['Dedans']);
    expect(res.body.results[0].distanceKm).toBe(10);
    await search({ distanceKm: 1 }).expect(200);
    await search({ distanceKm: 500 }).expect(200);
    await search({ distanceKm: 0 }).expect(400);
    await search({ distanceKm: 501 }).expect(400);
  });

  it('profil déjà accepté ou refusé : ne revient pas', async () => {
    const { profile } = await createRider({ name: 'DéjàVu' });
    await createRider({ name: 'Nouveau' });
    await prisma.matchDecision.create({
      data: { actorUserId: searcherId, targetProfileId: profile.id, decision: 'REFUSE' },
    });
    expect(names(await search({}).expect(200))).toEqual(['Nouveau']);
  });

  it.each(['searcher', 'candidate'] as const)('blocage individuel (%s) : le profil bloqué ne revient pas', async (blocker) => {
    const { user: blocked } = await createRider({ name: 'Bloqué' });
    await createRider({ name: 'Libre' });
    await prisma.conversation.create({
      data: {
        members: {
          create: [
            { userId: searcherId, blockedAt: blocker === 'searcher' ? new Date() : null },
            { userId: blocked.id, blockedAt: blocker === 'candidate' ? new Date() : null },
          ],
        },
      },
    });
    expect(names(await search({}).expect(200))).toEqual(['Libre']);
  });

  it.each(['searcher', 'candidate'] as const)('blocage de groupe (%s) : ne bloque pas individuellement les membres', async (blocker) => {
    const { user: first } = await createRider({ name: 'Premier' });
    const { user: second } = await createRider({ name: 'Second' });
    await prisma.conversation.create({
      data: {
        members: {
          create: [
            { userId: searcherId, blockedAt: blocker === 'searcher' ? new Date() : null },
            { userId: first.id, blockedAt: blocker === 'candidate' ? new Date() : null },
            { userId: second.id },
          ],
        },
      },
    });
    expect(names(await search({}).expect(200)).sort()).toEqual(['Premier', 'Second']);

    // Une conversation individuelle bloquée reste prioritaire sur le groupe.
    await prisma.conversation.create({
      data: {
        members: {
          create: [
            { userId: searcherId },
            { userId: first.id, blockedAt: new Date() },
          ],
        },
      },
    });
    expect(names(await search({}).expect(200))).toEqual(['Second']);
  });

  it('compte en cours de suppression : ne revient pas', async () => {
    await createRider({ name: 'Supprimé', deletedAt: new Date() });
    await createRider({ name: 'Actif' });
    expect(names(await search({}).expect(200))).toEqual(['Actif']);
  });

  it('pagination : 25 riders au même kilomètre, pages de 10 → 10 + 10 + 5, sans doublon ni oubli', async () => {
    // Trois tranches d'activité mélangées : le curseur doit les traverser sans trou.
    const ages = [1, 20, 90];
    for (let i = 0; i < 25; i += 1) {
      await createRider({ name: `R${String(i).padStart(2, '0')}`, activeDaysAgo: ages[i % 3] });
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    const sizes: number[] = [];
    for (let page = 0; page < 5; page += 1) {
      const res = await search({ limit: 10, ...(cursor ? { cursor } : {}) }).expect(200);
      sizes.push(res.body.results.length);
      seen.push(...res.body.results.map((r: { id: string }) => r.id));
      if (!res.body.hasMore) break;
      cursor = res.body.nextCursor;
    }
    expect(sizes).toEqual([10, 10, 5]);
    expect(new Set(seen).size).toBe(25);
  });
});
