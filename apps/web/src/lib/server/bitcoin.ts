import "server-only";
import { z } from "zod";
import { ProviderError, fetchJson } from "@radar/core";
import type { Block } from "@/lib/beast/life";
import { cached } from "./cache";

const PROVIDER = "mempool.space";
const PAGE = 15;
const page = z
  .array(z.object({ height: z.number(), id: z.string(), previousblockhash: z.string(), timestamp: z.number(), tx_count: z.number(), extras: z.object({ totalFees: z.number() }) }))
  .min(1);

const get = (path: string) => fetchJson<unknown>(`https://mempool.space/api/${path}`, { provider: PROVIDER, timeoutMs: 8_000, retries: 2 });
const loadPage = async (from: number): Promise<Block[]> =>
  page.parse(await get(`v1/blocks/${from}`)).map((b) => ({ height: b.height, id: b.id, prev: b.previousblockhash, timestamp: b.timestamp, txs: b.tx_count, fees: b.extras.totalFees }));

/** Tip height, at most `maxAgeMs` old. */
export const tipHeight = (maxAgeMs = 10_000) => cached(`btc-tip:${maxAgeMs}`, maxAgeMs, async () => z.number().int().positive().parse(await get("blocks/tip/height")));

/** Blocks from `end - count + 1` to `end`, oldest first, reusing `have` where it still links up. */
async function chain(end: number, count: number, have: Map<number, Block>): Promise<Block[]> {
  const heights = Array.from({ length: count }, (_, i) => end - count + 1 + i);
  // A reorg can leave known blocks that no longer connect; the second attempt starts clean.
  for (const known of [have, new Map<number, Block>()]) {
    const next = new Map(heights.flatMap((h) => (known.has(h) ? [[h, known.get(h)!] as const] : [])));
    const pages = new Set([end]);
    for (let h = end; h > end - count; h -= PAGE) if (heights.some((x) => x <= h && x > h - PAGE && !next.has(x))) pages.add(h);
    for (const b of (await Promise.all([...pages].map(loadPage))).flat()) next.set(b.height, b);
    const blocks = heights.map((h) => next.get(h));
    if (blocks.every((b, i): b is Block => !!b && (i === 0 || b.prev === blocks[i - 1]?.id))) return blocks;
  }
  throw new ProviderError("PROVIDER_ERROR", `${PROVIDER} returned an inconsistent chain`, PROVIDER);
}

let latest = new Map<number, Block>();

/** The newest `count` mainnet blocks. Only pages that are missing get fetched. */
export const latestBlocks = (count: number): Promise<Block[]> =>
  cached(`btc-latest:${count}`, 10_000, async () => {
    const tip = await tipHeight();
    // Right after a block lands, some mempool.space servers do not have it yet: stay one block behind until they agree.
    const blocks = await chain(tip, count, latest).catch(() => chain(tip - 1, count, latest));
    latest = new Map(blocks.map((b) => [b.height, b]));
    return blocks;
  });

/** Blocks ending at a past height, or null when it is not mined yet or more than `maxAge` blocks old. */
export async function pastBlocks(end: number, count: number, maxAge: number): Promise<Block[] | null> {
  const tip = await tipHeight();
  if (end > tip || end <= tip - maxAge) return null;
  return cached(`btc-past:${end}:${count}`, 10 * 60_000, () => chain(end, count, new Map()));
}
