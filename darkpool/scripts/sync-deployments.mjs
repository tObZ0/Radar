// Copies contracts/deployments/*.json into apps/web/src/generated/deployments.json (keyed by chain id).
// The web app pins contract addresses at build time; it never trusts addresses served by the API.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
const dir = new URL("../contracts/deployments/", import.meta.url);
const out = {};
if (existsSync(dir)) {
  for (const f of readdirSync(dir).filter((f) => /^\d+\.json$/.test(f))) {
    const d = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    if (d.chainId === 31337 && process.env.NEXT_PUBLIC_ENABLE_LOCAL !== "1") continue;
    out[d.chainId] = d;
  }
}
mkdirSync(new URL("../apps/web/src/generated/", import.meta.url), { recursive: true });
writeFileSync(new URL("../apps/web/src/generated/deployments.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(`deployments synced: ${Object.keys(out).join(", ") || "none"}`);
