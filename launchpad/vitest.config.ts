import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: { alias: { "server-only": at("./test/app/empty.ts"), "@": at("./src") } },
  test: { include: ["test/app/**/*.test.ts"], environment: "node" },
});
