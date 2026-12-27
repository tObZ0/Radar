// Runs both end-to-end suites at once. Needs a build: npm run build && npm run test:e2e
import { spawn } from "node:child_process";
const run = (f) => new Promise((ok) => { let out = ""; const p = spawn("node", [f]); for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { out += d; }); p.on("exit", (c) => { console.log(out); ok(c); }); });
const codes = await Promise.all(["e2e/demo.mjs", "e2e/chain.mjs"].map(run));
process.exit(codes.some(Boolean) ? 1 : 0);
