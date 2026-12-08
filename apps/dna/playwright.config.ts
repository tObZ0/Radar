import { defineConfig, devices } from "@playwright/test";

/** E2E for Wallet DNA against a production build (`next build` must have run). Uses the synthetic demo network only. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3001",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : undefined,
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "pnpm start",
    url: "http://localhost:3001/api/health",
    reuseExistingServer: true,
    timeout: 120_000,
    env: { DNA_JOB_MODE: "inline", DNA_DEMO_ENABLED: "true" },
  },
});
