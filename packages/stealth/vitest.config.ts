import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 30_000,
    // The reference SDK ships ESM with extension-less relative imports; let Vite resolve them.
    server: { deps: { inline: ["@scopelift/stealth-address-sdk"] } },
  },
});
