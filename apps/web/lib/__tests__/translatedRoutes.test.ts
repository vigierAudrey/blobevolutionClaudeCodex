import { isTranslatedRoute } from '../translatedRoutes';

describe('isTranslatedRoute', () => {
  it('accepte les pages traduites', () => {
    expect(isTranslatedRoute('/')).toBe(true);
    expect(isTranslatedRoute('/login')).toBe(true);
    expect(isTranslatedRoute('/register/')).toBe(true);
    expect(isTranslatedRoute('/forgot-password')).toBe(true);
  });

  it('refuse les pages non traduites', () => {
    expect(isTranslatedRoute('/dashboard')).toBe(false);
    expect(isTranslatedRoute('/matching/results')).toBe(false);
    expect(isTranslatedRoute('/login-pro')).toBe(false);
    expect(isTranslatedRoute(null)).toBe(false);
  });
});
