/**
 * Live provider check: runs the real pipeline (history provider + prices) on
 * real wallets and prints coverage, timing, warnings and key results.
 *
 *   pnpm --filter @radar/dna live-check --network ethereum --plan PRO 0xabc… 0xdef…
 *   pnpm --filter @radar/dna live-check --network ethereum --sample 20      # sample active traders from recent token transfers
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
if (!network) throw new Error("unknown network");

// Popular tokens per network to sample active traders from (recent transfers via Blockscout).
const SAMPLE_TOKENS: Record<string, string[]> = {
  ethereum: ["0x6982508145454ce325ddbe47a25d4ec3d2311933", "0x95ad61b0a150d79219dcf64e1e6cc01f0b64c4ce", "0x514910771af9ca656af840dff83e8264ecf986ca", "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984"],
  base: ["0x532f27101965dd16442e59d40670faf5ebb142e4", "0x4ed4e862860bed51a9570b96d89af5e1b0efefed"],
};

async function sampleWallets(n: number): Promise<string[]> {
  const host = network!.explorerUrl.replace(/\/$/, "");
  const found = new Map<string, number>();
  for (const t of SAMPLE_TOKENS[network!.slug] ?? []) {
    const r = await fetch(`${host}/api/v2/tokens/${t}/transfers`);
    if (!r.ok) {
      console.warn(`sample ${t}: HTTP ${r.status}`);
      continue;
    }
    const j = (await r.json()) as { items: { to: { hash: string; is_contract: boolean }; from: { hash: string; is_contract: boolean } }[] };
    for (const it of j.items) for (const s of [it.to, it.from]) if (s && !s.is_contract) found.set(s.hash.toLowerCase(), (found.get(s.hash.toLowerCase()) ?? 0) + 1);
  }
  return [...found.keys()].slice(0, n);
}

const wallets = sample ? await sampleWallets(sample) : args.map((a) => a.toLowerCase());
const rows: Record<string, unknown>[] = [];
for (const w of wallets) {
  const t0 = Date.now();
  try {
    const p = await analyzeWallet(network, w, { plan, force: true });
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
