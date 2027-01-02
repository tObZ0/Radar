import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3100',
    // e.g. a preinstalled Chromium
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : undefined,
  },
  webServer: {
    command: 'pnpm build && pnpm start',
    url: 'http://localhost:3100',
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    env: { SEALPAD_DATA_DIR: 'test-results/data' },
  },
});
