// Jehre's E2E suite and reference captures (tests/e2e): Chromium, a computer (1440 × 900) and a phone (390 × 844).
// The app is the built one (`npm run build`), served on port 3200; Supabase is answered by tests/e2e/fixtures.mjs.
//   npm run test:e2e            run the suite, compare with the reference captures
//   npm run test:e2e:update     (re)make the reference captures in tests/e2e/snapshots/
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3200);
const BASE = process.env.BASE ?? `http://localhost:${PORT}`;
// a Chromium already on the machine (CHROMIUM_PATH), otherwise the one Playwright installed
const launchOptions = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /.*\.spec\.mjs$/,
  outputDir: './test-results',
  snapshotPathTemplate: '{testDir}/snapshots/{projectName}/{arg}{ext}',
  timeout: 90_000,
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled', caret: 'hide', scale: 'css' } },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : [['list']],
  use: {
    baseURL: BASE,
    trace: 'off',
    screenshot: 'only-on-failure',
    locale: 'fr-FR',
    timezoneId: 'Africa/Abidjan',
    reducedMotion: 'reduce',
    launchOptions,
  },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: 'mobile', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } },
  ],
  webServer: process.env.BASE ? undefined : {
    command: `npx next start -p ${PORT}`,
    url: `${BASE}/admin/`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
