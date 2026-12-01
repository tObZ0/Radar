import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { PROOF_DEPTH } from "../src/launch.js";

/** Official Semaphore v4 trusted-setup artifacts shipped on npm (no network fetch at proof time). */
export function localArtifacts() {
  const require = createRequire(import.meta.url);
  const dir = dirname(require.resolve("@zk-kit/semaphore-artifacts/package.json"));
  return { wasm: join(dir, `semaphore-${PROOF_DEPTH}.wasm`), zkey: join(dir, `semaphore-${PROOF_DEPTH}.zkey`) };
}
