// Jehre — end-to-end checks (npm run test:e2e): Chromium on a computer (1440 × 900) and a phone (390 × 844), in an
// isolated test session (e2e/mock.mjs answers Supabase in the browser, e2e/stand-in.mjs answers the server). The built
// app is started here (run `npm run build` first). A failed check keeps its screenshot (test-results/, the CI artifact).
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3180);
const SB_PORT = Number(process.env.SB_PORT ?? 3199);
process.env.BASE = process.env.BASE ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.mjs$/,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  outputDir: 'test-results',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL: process.env.BASE, screenshot: 'only-on-failure', trace: 'off' },
  projects: [
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'telephone', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    { command: 'node e2e/stand-in.mjs', url: `http://127.0.0.1:${SB_PORT}/health`, env: { SB_PORT: String(SB_PORT) }, reuseExistingServer: !process.env.CI },
    { command: `node node_modules/next/dist/bin/next start -p ${PORT}`, url: `http://localhost:${PORT}/compte/`, env: { JEERE_SB_URL: `http://127.0.0.1:${SB_PORT}` }, timeout: 60_000, reuseExistingServer: !process.env.CI },
  ],
});
