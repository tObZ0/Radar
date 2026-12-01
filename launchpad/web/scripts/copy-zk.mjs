// Copies the official Semaphore v4 depth-20 proving artifacts into public/zk so proofs are generated
// in the browser without contacting any third-party artifact CDN.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const dir = dirname(require.resolve("@zk-kit/semaphore-artifacts/package.json"));
const out = new URL("../public/zk/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
for (const f of ["semaphore-20.wasm", "semaphore-20.zkey"]) {
  if (!existsSync(join(out, f))) copyFileSync(join(dir, f), join(out, f));
}
console.log("zk artifacts ready in public/zk");
