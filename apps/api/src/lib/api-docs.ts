/**
 * Documentation interactive de l'API (Swagger UI, /openapi.json, /openapi.yaml).
 *
 * Fermée par défaut quand NODE_ENV=production ; ouverte en développement et en test.
 * API_DOCS_ENABLED=true|false force le comportement (ex. pré-production).
 */
export function isApiDocsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const flag = env.API_DOCS_ENABLED?.trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return env.NODE_ENV !== 'production';
}
