import { z } from "zod";
import { getChain, getChains, isTxHash, parseAddress, DEFAULT_CHAIN_SLUG } from "@radar/chains";
import { getClient } from "@radar/core";
import { erc20Abi } from "@radar/core";
import { prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
const q = z.object({ q: z.string().trim().min(1).max(120), chain: z.string().optional() });

export type SearchResult =
  | { kind: "token"; chain: string; address: string; label: string; detail?: string }
  | { kind: "wallet" | "contract"; chain: string; address: string; label: string; detail?: string }
  | { kind: "tx"; chain: string; hash: string; label: string }
  | { kind: "pool"; chain: string; address: string; label: string };

/**
 * GET /api/search?q=&chain= — classifies input: address (probed on-chain as
 * token / contract / wallet), tx hash (looked up on the selected chain), or a
 * symbol/name matched against tokens RADAR has indexed.
 */
export const GET = route({ rpm: 90 }, async ({ req }) => {
  const { q: input, chain: chainSlug } = parseQuery(req, q);
  const chain = getChain(chainSlug ?? DEFAULT_CHAIN_SLUG) ?? getChains()[0]!;
  const results: SearchResult[] = [];
  const address = parseAddress(input);
  if (/^0x[0-9a-fA-F]{40}$/.test(input) && !address) return ok({ results, error: "Invalid address checksum" });
  if (address) {
    const client = getClient(chain, { timeoutMs: 6_000, retryCount: 1 });
    const code = await client.getCode({ address }).catch(() => undefined);
    if (code === undefined) return ok({ results: [{ kind: "wallet", chain: chain.slug, address, label: "Open as wallet", detail: `${chain.name} RPC unreachable — type not verified` }] });
    if (code === "0x") results.push({ kind: "wallet", chain: chain.slug, address, label: "Wallet", detail: chain.name });
    else {
      const [symbol, token0] = await Promise.all([
        client.readContract({ address, abi: erc20Abi, functionName: "symbol" }).catch(() => null),
        client.readContract({ address, abi: [{ type: "function", name: "token0", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }], functionName: "token0" }).catch(() => null),
      ]);
      if (token0) results.push({ kind: "pool", chain: chain.slug, address, label: "Liquidity pool" });
      if (symbol) results.push({ kind: "token", chain: chain.slug, address, label: symbol, detail: `ERC-20 on ${chain.name}` });
      results.push({ kind: "contract", chain: chain.slug, address, label: "Contract risk analysis", detail: chain.name });
      results.push({ kind: "wallet", chain: chain.slug, address, label: "Contract as wallet (balances/history)", detail: chain.name });
    }
    return ok({ results });
  }
  if (isTxHash(input)) {
    results.push({ kind: "tx", chain: chain.slug, hash: input.trim(), label: `Transaction on ${chain.name}` });
    return ok({ results });
  }
  const tokens = await prisma.token.findMany({
    where: { OR: [{ symbol: { equals: input, mode: "insensitive" } }, { symbol: { startsWith: input, mode: "insensitive" } }, { name: { contains: input, mode: "insensitive" } }] },
    take: 10,
    orderBy: { firstSeenAt: "desc" },
  });
  for (const t of tokens) {
    const c = getChain(t.chainId);
    if (c) results.push({ kind: "token", chain: c.slug, address: t.address, label: t.symbol ?? t.address, detail: `${t.name ?? ""} · ${c.name}` });
  }
  return ok({ results, note: "Symbol search covers tokens RADAR has already indexed or looked up." });
});
