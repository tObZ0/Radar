import { defineConfig, devices } from "@playwright/test";

/**
 * E2E for Wallet DNA against a production build (`next build` must have run). Uses the synthetic demo network only.
 * DNA_E2E_PORT picks another port (default 3001). The server runs with NODE_ENV=test so the sign-in test can read
 * magic links from the API (DNA_EMAIL_DEV_EXPOSE, which dnaConfig() refuses under NODE_ENV=production).
 */
const port = process.env.DNA_E2E_PORT ?? "3001";
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : undefined,
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `pnpm exec next start -p ${port}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { DNA_JOB_MODE: "inline", DNA_DEMO_ENABLED: "true", NODE_ENV: "test", DNA_EMAIL_DEV_EXPOSE: "1", DNA_AUTH_MAX_PER_IP: "100", RESEND_API_KEY: "", DNA_APP_URL: "" },
  },
});
