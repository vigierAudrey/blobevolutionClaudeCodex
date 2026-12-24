/**
 * Précision de localisation et pagination du matching — sans base de données.
 *
 *  A) Arrondi des positions enregistrées (profil 2 décimales, spot de cours 3).
 *  B) Curseur : uniquement des kilomètres entiers, version vérifiée.
 *  C) Recherche depuis 3 points : réponses identiques pour toutes les positions
 *     d'une même maille de la grille.
 *  D) Pertinence : mêmes riders et même ordre qu'avec les distances exactes,
 *     à la marge d'arrondi près.
 *
 * La distance est calculée ici par haversine (sphère) ; PostGIS utilise le
 * sphéroïde, l'écart (< 0,5 %) est sans effet sur ces assertions.
 */

import {
  coarsenCoordinate,
  coarsenOptionalCoordinate,
  toPublicDistanceKm,
  LESSON_SPOT_DECIMALS,
} from '../../../lib/location-precision';
import { encodeCursor, decodeCursor, acceptedLevels } from '../matching.controller';

type Point = { lat: number; lng: number };

function haversineMeters(a: Point, b: Point): number {
  const R = 6_371_008.8;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const coarsen = (p: Point): Point => ({ lat: coarsenCoordinate(p.lat), lng: coarsenCoordinate(p.lng) });

/** Ce que l'API renvoie pour un rider : km entiers depuis la position enregistrée. */
const apiDistanceKm = (searcher: Point, riderTrue: Point) =>
  toPublicDistanceKm(haversineMeters(searcher, coarsen(riderTrue)));

// Trois points de recherche (territoire pilote + bassin bordelais)
const SEARCHERS: Record<string, Point> = {
  lacanauOcean: { lat: 45.0013, lng: -1.2006 },
  carcansPlage: { lat: 45.0839, lng: -1.1874 },
  bordeaux: { lat: 44.8378, lng: -0.5792 },
};

// Riders fictifs (positions telles qu'envoyées par un téléphone)
const RIDERS: Array<{ id: string } & Point> = [
  { id: 'r01', lat: 45.003871, lng: -1.193412 },
  { id: 'r02', lat: 44.987654, lng: -1.142233 },
  { id: 'r03', lat: 45.091234, lng: -1.170021 },
  { id: 'r04', lat: 45.152311, lng: -1.153377 },
  { id: 'r05', lat: 45.208765, lng: -1.157654 },
  { id: 'r06', lat: 44.958812, lng: -1.089123 },
  { id: 'r07', lat: 44.861234, lng: -0.612345 },
  { id: 'r08', lat: 44.819876, lng: -0.551234 },
  { id: 'r09', lat: 44.902345, lng: -0.703456 },
  { id: 'r10', lat: 45.041234, lng: -1.120987 },
  { id: 'r11', lat: 44.776543, lng: -1.144321 },
  { id: 'r12', lat: 45.067891, lng: -1.012345 },
];

describe('A) arrondi des positions enregistrées', () => {
  it('profil : 2 décimales', () => {
    expect(coarsenCoordinate(45.003871)).toBe(45);
    expect(coarsenCoordinate(-1.193412)).toBe(-1.19);
    expect(coarsenCoordinate(44.987654)).toBe(44.99);
  });

  it('spot de cours : 3 décimales', () => {
    expect(coarsenCoordinate(45.003871, LESSON_SPOT_DECIMALS)).toBe(45.004);
    expect(coarsenCoordinate(-1.193412, LESSON_SPOT_DECIMALS)).toBe(-1.193);
  });

  it('null / undefined conservés, pas de -0', () => {
    expect(coarsenOptionalCoordinate(null)).toBeNull();
    expect(coarsenOptionalCoordinate(undefined)).toBeUndefined();
    expect(Object.is(coarsenCoordinate(-0.001), 0)).toBe(true);
  });

  it('deux positions fines différentes dans la même maille → valeur enregistrée identique', () => {
    expect(coarsen({ lat: 45.00012, lng: -1.19011 })).toEqual(coarsen({ lat: 45.00487, lng: -1.19493 }));
  });
});

describe('B) curseur de pagination', () => {
  const id = '11111111-2222-4333-8444-555555555555';

  it('ne contient que des km entiers', () => {
    const token = encodeCursor({ v: 3, s: 'distance', d: 7, a: 0, i: id });
    const raw = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    expect(raw).toEqual({ v: 3, s: 'distance', d: 7, a: 0, i: id });
    expect(decodeCursor(token, 'distance')).toEqual({ v: 3, s: 'distance', d: 7, a: 0, i: id });
  });

  it('refuse une distance non entière ou nulle', () => {
    for (const d of [7.25, 1234.5678, 0, -3]) {
      const token = Buffer.from(JSON.stringify({ v: 3, s: 'distance', d, a: 0, i: id })).toString('base64url');
      expect(() => decodeCursor(token, 'distance')).toThrow('Invalid cursor');
    }
  });

  it('refuse une autre version de curseur', () => {
    for (const v of [1, 2]) {
      const token = Buffer.from(JSON.stringify({ v, s: 'distance', d: 7, i: id })).toString('base64url');
      expect(() => decodeCursor(token, 'distance')).toThrow('Invalid cursor');
    }
  });

  it("refuse une tranche d'activité hors de 0, 1, 2", () => {
    for (const a of [-1, 3, 0.5, '0', null]) {
      const token = Buffer.from(JSON.stringify({ v: 3, s: 'distance', d: 7, a, i: id })).toString('base64url');
      expect(() => decodeCursor(token, 'distance')).toThrow('Invalid cursor');
    }
  });
});

describe('C) recherche depuis 3 points : granularité de la maille', () => {
  it("toutes les positions d'une même maille donnent exactement les mêmes réponses", () => {
    const a = { lat: 45.00012, lng: -1.19011 };
    const b = { lat: 45.00487, lng: -1.19493 }; // ≈ 650 m de a
    expect(haversineMeters(a, b)).toBeGreaterThan(500);
    for (const s of Object.values(SEARCHERS)) {
      expect(apiDistanceKm(s, a)).toBe(apiDistanceKm(s, b));
    }
  });

  it("les positions compatibles avec les 3 réponses couvrent toute une maille (≈ 1 km²)", () => {
    const rider = RIDERS[0];
    const observed = Object.values(SEARCHERS).map((s) => apiDistanceKm(s, rider));

    // Parcours (pas de 0,001° ≈ 100 m) autour du rider : positions donnant les mêmes réponses.
    const compatible: Point[] = [];
    for (let dLat = -0.03; dLat <= 0.03; dLat += 0.001) {
      for (let dLng = -0.03; dLng <= 0.03; dLng += 0.001) {
        const candidate = { lat: rider.lat + dLat, lng: rider.lng + dLng };
        const answers = Object.values(SEARCHERS).map((s) => apiDistanceKm(s, candidate));
        if (answers.every((v, i) => v === observed[i])) compatible.push(candidate);
      }
    }

    let maxSpread = 0;
    for (const p of compatible) maxSpread = Math.max(maxSpread, haversineMeters(p, rider));
    // Toute la maille (≈ 1,1 km × 0,8 km, soit ~100 points de 100 m) donne les
    // mêmes réponses, dont des points à plus de 500 m.
    expect(compatible.length).toBeGreaterThanOrEqual(80);
    expect(maxSpread).toBeGreaterThan(500);
  });
});

describe('D) pertinence du matching avec positions arrondies', () => {
  const RADIUS_KM = 20;

  for (const [name, searcher] of Object.entries(SEARCHERS)) {
    it(`${name} : distances à ±1,5 km, mêmes riders hors bord du rayon, ordre conservé`, () => {
      const rows = RIDERS.map((r) => ({
        id: r.id,
        trueKm: haversineMeters(searcher, r) / 1000,
        apiKm: apiDistanceKm(searcher, r),
        coarseKm: haversineMeters(searcher, coarsen(r)) / 1000,
      }));

      for (const r of rows) {
        expect(Math.abs(r.apiKm - r.trueKm)).toBeLessThanOrEqual(1.5);
      }

      // Filtre de rayon (ST_DWithin sur la position enregistrée)
      const exactSet = new Set(rows.filter((r) => r.trueKm <= RADIUS_KM).map((r) => r.id));
      const coarseSet = new Set(rows.filter((r) => r.coarseKm <= RADIUS_KM).map((r) => r.id));
      for (const r of rows) {
        if (exactSet.has(r.id) !== coarseSet.has(r.id)) {
          // Seuls les riders à moins d'1 km du bord peuvent changer de côté
          expect(Math.abs(r.trueKm - RADIUS_KM)).toBeLessThan(1);
        }
      }
      expect(coarseSet.size).toBeGreaterThan(0);

      // Ordre API : km entier puis id ; une inversion n'est tolérée qu'entre
      // riders dont les vraies distances diffèrent de moins de 2 km.
      const apiOrder = rows
        .filter((r) => coarseSet.has(r.id))
        .sort((a, b) => a.apiKm - b.apiKm || a.id.localeCompare(b.id));
      for (let i = 0; i < apiOrder.length; i++) {
        for (let j = i + 1; j < apiOrder.length; j++) {
          if (apiOrder[i].trueKm > apiOrder[j].trueKm) {
            expect(apiOrder[i].trueKm - apiOrder[j].trueKm).toBeLessThan(2);
          }
        }
      }
    });
  }
});

describe('D) niveaux voisins', () => {
  it('accepte le niveau demandé et ses voisins immédiats', () => {
    expect(acceptedLevels('beginner')).toEqual(['beginner', 'intermediate']);
    expect(acceptedLevels('intermediate')).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(acceptedLevels('advanced')).toEqual(['intermediate', 'advanced']);
    expect(acceptedLevels('anytime')).toBeNull();
  });
});
