import { defineConfig, devices } from "@playwright/test";

/**
 * E2E against a production build (`next build` must have run).
 * Requires a running worker that has indexed at least one block.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : undefined, // e.g. a preinstalled Chromium
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: "pnpm start",
    url: "http://localhost:3000/api/status",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
