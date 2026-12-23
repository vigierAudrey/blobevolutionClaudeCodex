/**
 * Précision de localisation des riders.
 *
 * - Position de profil (matching entre riders) : 2 décimales
 *   (≈ 1,1 km en latitude, ≈ 0,8 km en longitude sous nos latitudes).
 * - Lieu d'une demande de cours (BloboMap pro) : 3 décimales (≈ 110 m),
 *   assez fin pour distinguer deux spots côtiers voisins.
 *
 * Ces arrondis sont appliqués avant enregistrement : la position GPS fine du
 * téléphone n'est jamais conservée. Les distances renvoyées sont des km entiers.
 */

export const PROFILE_LOCATION_DECIMALS = 2;
export const LESSON_SPOT_DECIMALS = 3;

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  // + 0 normalise -0 en 0
  return Math.round(value * factor) / factor + 0;
}

export function coarsenCoordinate(value: number, decimals: number = PROFILE_LOCATION_DECIMALS): number {
  return roundTo(value, decimals);
}

/** Variante qui conserve null / undefined tels quels. */
export function coarsenOptionalCoordinate<T extends number | null | undefined>(
  value: T,
  decimals: number = PROFILE_LOCATION_DECIMALS,
): T {
  return (typeof value === 'number' ? roundTo(value, decimals) : value) as T;
}

/** Distance publique en km entiers, jamais « 0 km ». */
export function toPublicDistanceKm(distanceMeters: number): number {
  return Math.max(1, Math.round(distanceMeters / 1000));
}
