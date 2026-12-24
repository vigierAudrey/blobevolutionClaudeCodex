import { defineConfig } from '@playwright/test';

// UI-only checks: all API responses are synthetic browser fixtures; no database or real accounts.
export default defineConfig({
  testDir: './apps/web/tests/visual',
  testMatch: '**/*.visual.ts',
  timeout: 120_000,
  workers: 1,
  outputDir: '/tmp/blob-ui-playwright',
  use: {
    baseURL: 'http://127.0.0.1:3017',
    viewport: { width: 360, height: 900 },
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'pnpm --filter @blobinfini/web exec next dev -p 3017',
    url: 'http://127.0.0.1:3017',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
