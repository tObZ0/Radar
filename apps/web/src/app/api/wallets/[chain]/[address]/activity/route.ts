import { z } from "zod";
import { getChains } from "@radar/chains";
import { getClient, withExplorer } from "@radar/core";
import { ok, route } from "@/lib/server/api";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
const params = z.object({ chain: chainParam, address: addressParam });
const q = z.object({
  type: z.enum(["transactions", "transfers", "networks"]).default("transactions"),
  cursor: z.string().max(800).optional(),
  token: z.string().optional(),
  from: z.coerce.number().int().optional(), // unix seconds
  to: z.coerce.number().int().optional(),
});

/**
 * GET /api/wallets/:chain/:address/activity
 *   type=transactions|transfers  paginated history from the explorer (filters: token, from, to)
 *   type=networks                nonce + balance on every registered chain (RPC), for "recently active networks"
 */
export const GET = route<{ chain: string; address: string }>({ rpm: 40 }, async ({ params: p, req }) => {
  const { chain, address } = params.parse(p);
  const f = q.parse(Object.fromEntries(req.nextUrl.searchParams));
  if (f.type === "networks") {
    const rows = await Promise.all(
      getChains().map(async (c) => {
        try {
          const cl = getClient(c, { timeoutMs: 5_000, retryCount: 0 });
          const [nonce, bal] = await Promise.all([cl.getTransactionCount({ address }), cl.getBalance({ address })]);
          return { chainId: c.id, slug: c.slug, name: c.name, ok: true, nonce, balance: bal.toString(), symbol: c.nativeCurrency.symbol, decimals: c.nativeCurrency.decimals };
        } catch (e) {
          return { chainId: c.id, slug: c.slug, name: c.name, ok: false, error: (e as Error).message.split("\n")[0] };
        }
      }),
    );
    return ok(rows, { source: "RPC eth_getTransactionCount / eth_getBalance per chain" });
  }
  const inRange = (ts: number) => (f.from == null || ts >= f.from) && (f.to == null || ts <= f.to);
  if (f.type === "transfers") {
    const token = f.token ? addressParam.parse(f.token) : undefined;
    const { data, provider } = await withExplorer(chain, (pr) => pr.tokenTransfers(address, { token, cursor: f.cursor }));
    return ok({ items: data.items.filter((t) => inRange(t.timestamp)), nextCursor: data.nextCursor ?? null }, { source: provider });
  }
  const { data, provider } = await withExplorer(chain, (pr) => pr.txList(address, f.cursor));
  return ok({ items: data.items.filter((t) => inRange(t.timestamp)), nextCursor: data.nextCursor ?? null }, { source: provider });
});
