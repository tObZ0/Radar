import { prisma, type PrismaClient } from "@rune/db";
import { takeSnapshot } from "@rune/intel";
import { type MarketProvider, OrdClient, ProviderError, fetchBtcPrice } from "@rune/providers";
import type { Logger } from "pino";

async function health(db: PrismaClient, provider: string, ok: boolean, latencyMs: number, detail?: string) {
  await db.providerHealth.create({ data: { provider, ok, latencyMs, detail: detail?.slice(0, 500) } });
}

/** BTC price + rune market quotes for the most active runes. Never writes a quote without a value. */
export async function syncMarket(market: MarketProvider, topN: number, log: Logger, db: PrismaClient = prisma) {
  const t0 = Date.now();
  try {
    const p = await fetchBtcPrice(process.env.ESPLORA_URL?.includes("mempool") ? process.env.ESPLORA_URL : undefined);
    await db.btcPrice.create({ data: { usd: p.usd, source: p.source, at: p.at } });
    await health(db, "mempool-prices", true, Date.now() - t0);
  } catch (e) {
    await health(db, "mempool-prices", false, Date.now() - t0, (e as Error).message);
    log.warn({ err: (e as Error).message }, "btc price sync failed");
  }

  if (!market.configured || topN === 0) return;
  const runes = await db.rune.findMany({ where: { cenotaph: false }, orderBy: [{ holders: "desc" }, { txCount: "desc" }], take: topN, select: { id: true, name: true, spacedName: true } });
  let ok = 0, failed = 0, lastErr = "";
  const t1 = Date.now();
  for (const r of runes) {
    try {
      const q = await market.quote(r);
      if (q && (q.priceSats !== null || q.marketCapSats !== null || q.volume24hSats !== null)) {
        await db.marketQuote.create({ data: { runeId: r.id, source: q.source, priceSats: q.priceSats, floorSats: q.floorSats, volume24hSats: q.volume24hSats, marketCapSats: q.marketCapSats, listings: q.listings } });
      }
      ok++;
    } catch (e) {
      failed++;
      lastErr = (e as Error).message;
      // stop early when the provider itself is down or unauthorized
      if (e instanceof ProviderError && (e.code === "UNAVAILABLE" || e.code === "NOT_CONFIGURED" || e.code === "TIMEOUT") && failed >= 2 && ok === 0) break;
    }
  }
  await health(db, market.name, failed === 0 || ok > 0, Date.now() - t1, failed ? `${ok} ok, ${failed} failed: ${lastErr}` : `${ok} runes`);
  if (failed) log.warn({ provider: market.name, ok, failed, err: lastErr }, "market sync had failures");
}

/** Holder snapshots for runes active since their last snapshot. */
export async function snapshotHolders(log: Logger, db: PrismaClient = prisma) {
  const st = await db.indexerState.findUnique({ where: { id: "runes" } });
  if (!st) return 0;
  const due = await db.$queryRaw<{ id: string }[]>`
    SELECT r.id FROM "Rune" r
    WHERE r.holders >= 2 AND r."lastActivity" IS NOT NULL
      AND r."lastActivity" > COALESCE((SELECT max(height) FROM "HolderSnapshot" s WHERE s."runeId" = r.id), -1)
    ORDER BY r.holders DESC LIMIT 500`;
  for (const r of due) await takeSnapshot(r.id, st.height, db);
  if (due.length) log.info({ runes: due.length, height: st.height }, "holder snapshots taken");
  return due.length;
}

/**
 * Data integrity: for complete runes, Σ unspent outputs and Σ holdings must
 * both equal minted − burned. Optionally cross-checks entries with an ord server.
 */
export async function checkIntegrity(log: Logger, db: PrismaClient = prisma, ordUrl?: string) {
  const t0 = Date.now();
  const rows = await db.$queryRaw<{ id: string; expected: string; utxo: string | null; held: string | null }[]>`
    SELECT r.id, (r.minted - r.burned)::text AS expected,
      (SELECT sum(amount)::text FROM "RuneOutput" o WHERE o."runeId" = r.id AND o."spentHeight" IS NULL) AS utxo,
      (SELECT sum(balance)::text FROM "Holding" h WHERE h."runeId" = r.id) AS held
    FROM "Rune" r WHERE r.complete ORDER BY r."lastActivity" DESC NULLS LAST LIMIT 300`;
  const bad = rows.filter((r) => BigInt(r.utxo ?? "0") !== BigInt(r.expected) || BigInt(r.held ?? "0") !== BigInt(r.expected));
  await health(db, "integrity:supply", bad.length === 0, Date.now() - t0, bad.length ? `${bad.length}/${rows.length} mismatches, e.g. ${bad.slice(0, 3).map((b) => `${b.id} expected ${b.expected} utxo ${b.utxo} held ${b.held}`).join("; ")}` : `${rows.length} runes balanced`);
  if (bad.length) log.error({ mismatches: bad.slice(0, 5) }, "supply integrity check failed");

  if (ordUrl) {
    const t1 = Date.now();
    try {
      const ord = new OrdClient(ordUrl);
      const st = await db.indexerState.findUnique({ where: { id: "runes" } });
      const ordHeight = await ord.height();
      if (st && ordHeight === st.height) {
        const sample = await db.rune.findMany({ where: { complete: true }, orderBy: { lastActivity: "desc" }, take: 25 });
        const diffs: string[] = [];
        for (const r of sample) {
          const o = await ord.rune(r.id);
          if (!o) { diffs.push(`${r.id} missing in ord`); continue; }
          if (o.entry.mints !== r.mints.toFixed(0) || o.entry.burned !== r.burned.toFixed(0) || o.entry.premine !== r.premine.toFixed(0) || o.entry.divisibility !== r.divisibility) diffs.push(`${r.id} differs`);
        }
        await health(db, "integrity:ord", diffs.length === 0, Date.now() - t1, diffs.length ? diffs.slice(0, 5).join("; ") : `${sample.length} runes match ord at ${ordHeight}`);
      } else await health(db, "integrity:ord", true, Date.now() - t1, `skipped: ord at ${ordHeight}, index at ${st?.height}`);
    } catch (e) {
      await health(db, "integrity:ord", false, Date.now() - t1, (e as Error).message);
    }
  }
  return bad.length;
}
