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

let known = new Map<number, Block>();

/** The latest `count` mainnet blocks, oldest first. Only missing pages are fetched; a reorg discards what is known. */
export const latestBlocks = (count: number): Promise<Block[]> =>
  cached(`btc-blocks:${count}`, 20_000, async () => {
    const tip = z.number().int().positive().parse(await get("blocks/tip/height"));
    const heights = Array.from({ length: count }, (_, i) => tip - count + 1 + i);
    for (const attempt of [0, 1]) {
      const next = new Map(attempt ? [] : heights.flatMap((h) => (known.has(h) ? [[h, known.get(h)!] as const] : [])));
      const pages = new Set<number>([tip]);
      for (let h = tip; h > tip - count; h -= PAGE) if (heights.some((x) => x <= h && x > h - PAGE && !next.has(x))) pages.add(h);
      for (const b of (await Promise.all([...pages].map(loadPage))).flat()) next.set(b.height, b);
      const blocks = heights.map((h) => next.get(h));
      if (blocks.every((b, i): b is Block => !!b && (i === 0 || b.prev === blocks[i - 1]?.id))) {
        known = new Map(blocks.map((b) => [b.height, b]));
        return blocks;
      }
    }
    throw new ProviderError("PROVIDER_ERROR", `${PROVIDER} returned an inconsistent chain`, PROVIDER);
  });
