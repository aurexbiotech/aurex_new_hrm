import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';
const databaseUrl = new URL(process.env.DATABASE_URL!);
databaseUrl.pathname = '/aurex_browser_' + Date.now();
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://127.0.0.1:3010',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/dev.mjs',
    url: 'http://127.0.0.1:3010/login',
    reuseExistingServer: false,
    env: {
      NEXT_DIST_DIR: '.next-e2e',
      DATABASE_URL: databaseUrl.toString(),
      API_PORT: '4010',
      API_URL: 'http://127.0.0.1:4010',
      APP_ORIGIN: 'http://127.0.0.1:3010',
    },
    timeout: 120_000,
  },
});
