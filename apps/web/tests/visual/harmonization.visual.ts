import { test, expect, type Page } from '@playwright/test';

const publicPages = ['/', '/login', '/register', '/forgot-password', '/about', '/terms', '/docs/rgpd', '/docs/security', '/securite-sessions', '/security-policy', '/security-hall-of-fame', '/promos', '/pro/promos'];
const adminPages = ['/admin/dashboard', '/admin/users', '/admin/users/fixture', '/admin/audit', '/admin/alerts', '/admin/analytics', '/admin/blobosphere', '/admin/blobosphere/editor', '/admin/conversations/blocked', '/admin/conversations/broadcast', '/admin/gdpr', '/admin/health', '/admin/permissions', '/admin/reports', '/admin/security', '/admin/security/logs', '/admin/security/login-attempts'];
const riderPages = ['/lesson-request', '/onboarding', '/matching/location?sport=surf&level=beginner', '/matching/results?sport=surf&level=beginner&date=anytime', '/pro/profile/preview'];

async function fixtures(page: Page, path: string) {
  if (path.startsWith('/admin/')) await page.context().addCookies([{ name: 'admin_session', value: '1', url: 'http://127.0.0.1:3017' }]);
  await page.addInitScript(() => {
    localStorage.setItem('blob_consent', JSON.stringify({ mode: 'limited', signals: { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }, updatedAt: new Date().toISOString() }));
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:3017') return route.continue();
    const p = url.pathname;
    let body: unknown = {};
    if (p === '/auth/me') body = { id: 'fixture', role: path.startsWith('/admin/') ? 'ADMIN' : path.startsWith('/pro/') ? 'PRO' : 'RIDER' };
    if (p === '/profile/me') body = { displayName: 'Rider démo', hasPhoto: false, wantsLesson: false };
    if (p === '/profile/disciplines') body = [];
    if (p === '/pro/me/preview') body = { businessName: 'École de surf de démonstration', bio: 'Une présentation de test.', radiusKm: 20 };
    if (p === '/matching/search') body = { results: [], total: 0, page: 1, pageSize: 5, hasMore: false };
    if (p === '/csrf-token') body = { csrfToken: 'visual-fixture' };
    let status = 200;
    if (p.startsWith('/admin/') || p.startsWith('/security/')) {
      status = 503;
      body = { message: 'Données temporairement indisponibles' };
    }
    if (p === '/admin/users') {
      status = 200;
      body = { users: [{ id: 'fixture', email: 'demo@example.invalid', role: 'PRO', displayName: 'Professionnel de démonstration avec un nom long', createdAt: '2026-01-01', proProfile: { businessName: 'École de démonstration', verified: false } }], pagination: { totalPages: 1 } };
    }
    await route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': 'http://127.0.0.1:3017', 'access-control-allow-credentials': 'true' }, body: JSON.stringify(body) });
  });
}

async function overflow(page: Page) {
  return page.locator('main').evaluate(main => Array.from(main.querySelectorAll('*')).filter(el => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1 || (rect.left >= -1 && rect.right <= innerWidth + 1)) return false;
    // Décor caché aux lecteurs d'écran (vagues, dégradés) : rogné par son conteneur, sans impact sur la lecture.
    if (el.closest('[aria-hidden="true"]')) return false;
    let parent = el.parentElement;
    while (parent && parent !== main) {
      if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return false;
      parent = parent.parentElement;
    }
    return true;
  }).slice(0, 5).map(el => ({ tag: el.tagName, text: el.textContent?.slice(0, 80) })));
}

for (const path of [...publicPages, ...riderPages, ...adminPages]) {
  test(`responsive light/dark: ${path}`, async ({ page }, testInfo) => {
    const crashes: string[] = [];
    page.on('pageerror', error => crashes.push(error.message));
    await fixtures(page, path);
    await page.goto(path, { waitUntil: 'networkidle' });
    // Fait défiler la page comme un utilisateur : les animations d'apparition
    // (cartes qui glissent à l'entrée dans l'écran) se terminent avant la mesure.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise(resolve => setTimeout(resolve, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(new RegExp(path.split('?')[0]));
    if (!path.startsWith('/admin/')) await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main')).not.toBeEmpty();
    if (path === '/lesson-request') await page.getByLabel('Je cherche un cours avec un professionnel').check();
    expect(crashes).toEqual([]);
    for (const dark of [false, true]) {
      await page.evaluate(value => document.documentElement.classList.toggle('dark', value), dark);
      for (const width of [360, 390, 430, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflow(page), `${path}, ${width}px, dark=${dark}`).toEqual([]);
        if (width === 360) await testInfo.attach(dark ? 'mobile-dark' : 'mobile-light', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      }
    }
  });
}
