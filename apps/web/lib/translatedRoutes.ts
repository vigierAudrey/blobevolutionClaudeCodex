/**
 * Pages réellement traduites dans les 5 langues.
 * Le choix de langue n'est proposé que sur ces pages : ailleurs, le contenu
 * reste en français et le sélecteur donnerait une fausse promesse.
 * Ajouter ici chaque page dont la traduction est terminée.
 */
export const TRANSLATED_ROUTES: readonly string[] = ['/', '/login', '/register', '/forgot-password'];

export function isTranslatedRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return TRANSLATED_ROUTES.includes(normalized);
}
