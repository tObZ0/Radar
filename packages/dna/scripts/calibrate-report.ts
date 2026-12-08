/**
 * Calibration report: distribution of every score component across the latest
 * stored live profile of each wallet on a network. Use it with live-check
 * samples to see which thresholds saturate or are rarely computable.
 *
 *   pnpm --filter @radar/dna calibrate-report --network ethereum
 *
 * Reads DnaProfile rows only (demo profiles are excluded); prints counts and
 * percentiles of each component's 0-100 value.
 */
import { prisma } from "@radar/db";
import { resolveNetwork } from "../src/server";
import type { DnaProfile } from "../src/types";

const args = process.argv.slice(2);
const i = args.indexOf("--network");
const network = resolveNetwork(i >= 0 ? args[i + 1]! : "ethereum");
if (!network || network.demo) throw new Error("choose a live network");

const rows = await prisma.dnaProfile.findMany({
  where: { chainId: network.chainId, dataMode: "LIVE" },
  orderBy: { generatedAt: "desc" },
  distinct: ["address"],
  select: { data: true },
});
const profiles = rows.map((r) => r.data as unknown as DnaProfile);
const q = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;

console.log(`${profiles.length} wallets on ${network.name} (latest live profile each)\n`);
for (const key of ["profitability", "earlyEntry", "discipline", "accumulation", "activity", "consistency"] as const) {
  const scored = profiles.map((p) => p.scores[key].value).filter((v): v is number => v !== null).sort((a, b) => a - b);
  console.log(`${key}: scored ${scored.length}/${profiles.length}${scored.length ? `  p10 ${q(scored, 0.1)}  p50 ${q(scored, 0.5)}  p90 ${q(scored, 0.9)}` : ""}`);
  const comps = new Map<string, { label: string; values: number[]; total: number }>();
  for (const p of profiles) {
    for (const c of p.scores[key].components) {
      const e = comps.get(c.key) ?? { label: c.label, values: [], total: 0 };
      e.total++;
      if (c.value !== null) e.values.push(c.value);
      comps.set(c.key, e);
    }
  }
  for (const [k, e] of comps) {
    const v = e.values.sort((a, b) => a - b);
    const at0 = v.filter((x) => x === 0).length;
    const at100 = v.filter((x) => x === 100).length;
    console.log(
      `  ${k.padEnd(20)} computable ${String(v.length).padStart(3)}/${e.total}` +
        (v.length ? `  p10 ${String(q(v, 0.1)).padStart(3)}  p50 ${String(q(v, 0.5)).padStart(3)}  p90 ${String(q(v, 0.9)).padStart(3)}  at 0: ${at0}  at 100: ${at100}` : ""),
    );
  }
  console.log("");
}
await prisma.$disconnect();
