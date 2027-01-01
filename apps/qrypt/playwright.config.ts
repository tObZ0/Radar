import { defineConfig, devices } from "@playwright/test";

const proxy = process.env.LIVE_RPC === "1" && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost" } : undefined;

/** Runs against the production build, so `pnpm build` must have run first. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
    proxy,
    // For a preinstalled Chromium, e.g. PW_CHROMIUM_PATH=/opt/pw-browsers/chromium
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 } }, testMatch: /site\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /(site|mobile)\.spec/ },
  ],
  webServer: { command: "pnpm start", url: "http://localhost:3100/icon.svg", reuseExistingServer: true, timeout: 60_000 },
});
