import { defineConfig } from "vitest/config";
// Needs a local validator: solana-test-validator --reset (RPC on 127.0.0.1:8899).
export default defineConfig({ test: { include: ["test/**/*.localnet.test.ts"], testTimeout: 90_000, hookTimeout: 90_000, fileParallelism: false } });
