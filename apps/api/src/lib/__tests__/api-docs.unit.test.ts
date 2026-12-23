import { isApiDocsEnabled } from '../api-docs';

describe('isApiDocsEnabled', () => {
  it('fermée en production par défaut', () => {
    expect(isApiDocsEnabled({ NODE_ENV: 'production' })).toBe(false);
  });

  it('ouverte en développement et en test', () => {
    expect(isApiDocsEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isApiDocsEnabled({ NODE_ENV: 'test' })).toBe(true);
  });

  it('API_DOCS_ENABLED force le comportement', () => {
    expect(isApiDocsEnabled({ NODE_ENV: 'production', API_DOCS_ENABLED: 'true' })).toBe(true);
    expect(isApiDocsEnabled({ NODE_ENV: 'development', API_DOCS_ENABLED: 'false' })).toBe(false);
    expect(isApiDocsEnabled({ NODE_ENV: 'production', API_DOCS_ENABLED: 'yes' })).toBe(false);
  });
});
