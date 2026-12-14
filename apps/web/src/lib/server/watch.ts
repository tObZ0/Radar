import "server-only";
import { z } from "zod";
import { prisma, type WatchlistItem } from "@rune/db";

export const SUBJECT = z.string().regex(/^(rune:\d+:\d+|wallet:[A-Za-z0-9]{14,100}|tx:[0-9a-f]{64})$/, "subject must be rune:<id>, wallet:<address> or tx:<txid>");

/** Attach live indexed facts to watchlist items (one query per kind). */
export async function decorateItems(items: WatchlistItem[]) {
  const runeIds = items.filter((i) => i.kind === "RUNE").map((i) => i.ref);
  const wallets = items.filter((i) => i.kind === "WALLET").map((i) => i.ref);
  const txids = items.filter((i) => i.kind === "TX").map((i) => i.ref);
  const [runes, walletStats, txs] = await Promise.all([
    runeIds.length ? prisma.rune.findMany({ where: { id: { in: runeIds } }, select: { id: true, spacedName: true, symbol: true, holders: true, txCount: true, lastActivity: true, complete: true } }) : [],
    wallets.length
      ? prisma.$queryRaw<{ owner: string; runes: number; last: number | null }[]>`
          SELECT owner, count(*) FILTER (WHERE balance > 0)::int AS runes, max("lastHeight") AS last FROM "Holding" WHERE owner = ANY(${wallets}::text[]) GROUP BY owner`
      : [],
    txids.length ? prisma.runeTx.findMany({ where: { txid: { in: txids } }, select: { txid: true, height: true, runeId: true } }) : [],
  ]);
  const rm = new Map(runes.map((r) => [r.id, r]));
  const wm = new Map(walletStats.map((w) => [w.owner, w]));
  return items.map((i) => ({
    ...i,
    rune: i.kind === "RUNE" ? (rm.get(i.ref) ?? null) : null,
    wallet: i.kind === "WALLET" ? (wm.get(i.ref) ?? { owner: i.ref, runes: 0, last: null }) : null,
    tx: i.kind === "TX" ? { height: txs.find((t) => t.txid === i.ref)?.height ?? null, runes: txs.filter((t) => t.txid === i.ref).length } : null,
  }));
}
