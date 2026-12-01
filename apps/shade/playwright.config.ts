import { defineConfig, devices } from "@playwright/test";
import { LOCAL_ENV } from "./e2e/env";

/**
 * SHADE end-to-end suite. Runs a production build against a local ganache chain that holds the
 * canonical ERC-5564 / ERC-6538 contracts (see e2e/local-chain.mjs), with an injected EIP-6963
 * test wallet. LIVE_RPC=1 additionally checks the real Elysium mainnet deployment.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:3100",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: "pnpm build && pnpm start",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: { ...LOCAL_ENV, NEXT_TELEMETRY_DISABLED: "1" },
  },
});
