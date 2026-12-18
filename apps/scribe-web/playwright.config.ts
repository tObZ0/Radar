import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests run against a running Scribe (web + database; worker recommended).
 * Start it first (`pnpm scribe:build && pnpm scribe:start`), then `pnpm scribe:e2e`.
 * Operator tests need SCRIBE_E2E_USER / SCRIBE_E2E_PASSWORD for an existing operator.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  use: { baseURL: process.env.SCRIBE_E2E_URL ?? "http://localhost:3100", trace: "off", launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {} },
});
