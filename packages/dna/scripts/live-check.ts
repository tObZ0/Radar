/**
 * Live provider check: runs the real pipeline (history provider + prices) on
 * real wallets and prints coverage, timing, warnings and key results.
 *
 *   pnpm --filter @radar/dna live-check --network ethereum --plan PRO 0xabc… 0xdef…
 *   pnpm --filter @radar/dna live-check --network ethereum --sample 20      # sample active traders from recent token transfers
 *   DNA_RAW_TTL_MIN=100000 pnpm --filter @radar/dna live-check --cached 0xabc…   # re-score stored histories without refetching
 *
 * Requires DATABASE_URL (profiles and caches are stored) and network access to the providers.
 */
import { prisma } from "@radar/db";
import { analyzeWallet, resolveNetwork } from "../src/server";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args.splice(i, 2)[1]! : d;
};
const network = resolveNetwork(opt("network", "ethereum"));
const plan = opt("plan", "PRO") as "FREE" | "PRO";
const sample = Number(opt("sample", "0"));
const out = opt("out", "");
// --cached: re-score from stored raw histories (set DNA_RAW_TTL_MIN high enough to reuse them).
const cachedIdx = args.indexOf("--cached");
const cached = cachedIdx >= 0 && Boolean(args.splice(cachedIdx, 1));
if (!network) throw new Error("unknown network");

// DEX routers per network: senders of recent router transactions are active traders.
const ROUTERS: Record<string, string[]> = {
  ethereum: ["0x66a9893cc07d91d95644aedd05d03f95e1dba8af", "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad", "0x111111125421ca6dc452d289314280a0f8842a65"],
  base: ["0x6ff5693b99212da76ad316178a184ab56d299b43", "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"],
  arbitrum: ["0xa51afafe0263b40edaef0df8781ea9aa03e381a3", "0x111111125421ca6dc452d289314280a0f8842a65"],
};
const BLOCKSCOUT: Record<string, string> = { ethereum: "https://eth.blockscout.com", base: "https://base.blockscout.com", arbitrum: "https://arbitrum.blockscout.com", optimism: "https://optimism.blockscout.com", polygon: "https://polygon.blockscout.com" };

async function sampleWallets(n: number): Promise<string[]> {
  const host = BLOCKSCOUT[network!.slug];
  if (!host) throw new Error(`no sampling host for ${network!.slug}`);
  const found = new Set<string>();
  for (const router of ROUTERS[network!.slug] ?? []) {
    let next = "";
    for (let page = 0; page < 4 && found.size < n * 3; page++) {
      const r = await fetch(`${host}/api/v2/addresses/${router}/transactions?filter=to${next}`);
      if (!r.ok) {
        console.warn(`sample ${router}: HTTP ${r.status}`);
        break;
      }
      const j = (await r.json()) as { items: { from: { hash: string; is_contract: boolean } }[]; next_page_params: Record<string, string | number> | null };
      for (const it of j.items) if (!it.from.is_contract) found.add(it.from.hash.toLowerCase());
      if (!j.next_page_params) break;
      next = "&" + new URLSearchParams(Object.entries(j.next_page_params).map(([k, v]) => [k, String(v)])).toString();
    }
  }
  // Deterministic spread: sort, then take every k-th address.
  const all = [...found].sort();
  const step = Math.max(1, Math.floor(all.length / n));
  return all.filter((_, i) => i % step === 0).slice(0, n);
}

const wallets = sample ? await sampleWallets(sample) : args.map((a) => a.toLowerCase());
const rows: Record<string, unknown>[] = [];
for (const w of wallets) {
  const t0 = Date.now();
  try {
    const p = await analyzeWallet(network, w, { plan, force: !cached });
    const m = p.metrics;
    const row = {
      wallet: w,
      ms: Date.now() - t0,
      complete: p.quality.coverage.complete,
      providers: p.quality.coverage.providers.join("+"),
      txs: m.totalTxs,
      swaps: m.swaps,
      trades: p.trades.length,
      priced: Math.round(p.quality.pricedTradeShare * 100) + "%",
      closed: m.closedPositions,
      realized: m.realizedPnlUsd.value === null ? `n/a(${m.realizedPnlUsd.reason})` : Math.round(m.realizedPnlUsd.value),
      winRate: m.winRate.value,
      earlyEval: p.early.evaluated,
      earlyHits: p.early.hits,
      scores: Object.fromEntries(Object.values(p.scores).map((s) => [s.key, s.value])),
      labels: p.classifications.map((c) => c.key),
      warnings: p.quality.warnings,
      unmatchedSells: p.quality.unmatchedSells,
      routedSells: p.trades.filter((t) => t.side === "sell" && t.proceedsTo).length,
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  } catch (e) {
    const row = { wallet: w, ms: Date.now() - t0, error: (e as Error).message.split("\n")[0] };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}
if (out) (await import("node:fs")).writeFileSync(out, JSON.stringify(rows, null, 2));
await prisma.$disconnect();
