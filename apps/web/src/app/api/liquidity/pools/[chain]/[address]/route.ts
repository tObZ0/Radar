import { z } from "zod";
import { getAddress } from "viem";
import { erc20Abi, getClient, getTokenMetadata, v2PairAbi, v3PoolAbi, toFloat } from "@radar/core";
import { prisma } from "@radar/db";
import { HttpError, ok, route } from "@/lib/server/api";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
const params = z.object({ chain: chainParam, address: addressParam });

/** GET /api/liquidity/pools/:chain/:address — live pool state from RPC plus indexed history. */
export const GET = route<{ chain: string; address: string }>({ rpm: 40 }, async ({ params: p }) => {
  const { chain, address } = params.parse(p);
  const client = getClient(chain);
  const code = await client.getCode({ address });
  if (!code || code === "0x") throw new HttpError(404, "NOT_A_CONTRACT", "No contract at this address");
  let token0: `0x${string}`, token1: `0x${string}`;
  try {
    [token0, token1] = await Promise.all([
      client.readContract({ address, abi: v2PairAbi, functionName: "token0" }),
      client.readContract({ address, abi: v2PairAbi, functionName: "token1" }),
    ]);
  } catch {
    throw new HttpError(422, "NOT_A_POOL", "Contract does not expose token0()/token1()");
  }
  const [m0, m1] = await Promise.all([getTokenMetadata(chain, client, token0), getTokenMetadata(chain, client, token1)]);
  let kind: "uniswap-v2" | "uniswap-v3" | "unknown" = "unknown";
  let reserves: { r0: number; r1: number } | null = null;
  let v3: { liquidity: string; tick: number; fee: number } | null = null;
  try {
    const [r0, r1] = await client.readContract({ address, abi: v2PairAbi, functionName: "getReserves" });
    kind = "uniswap-v2";
    reserves = { r0: toFloat(r0, m0.decimals), r1: toFloat(r1, m1.decimals) };
  } catch {
    try {
      const [slot0, liq, fee, b0, b1] = await Promise.all([
        client.readContract({ address, abi: v3PoolAbi, functionName: "slot0" }),
        client.readContract({ address, abi: v3PoolAbi, functionName: "liquidity" }),
        client.readContract({ address, abi: v3PoolAbi, functionName: "fee" }),
        client.readContract({ address: token0, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
        client.readContract({ address: token1, abi: erc20Abi, functionName: "balanceOf", args: [address] }),
      ]);
      kind = "uniswap-v3";
      v3 = { liquidity: liq.toString(), tick: slot0[1], fee };
      reserves = { r0: toFloat(b0, m0.decimals), r1: toFloat(b1, m1.decimals) };
    } catch {
      /* unknown AMM */
    }
  }
  const factory = await client.readContract({ address, abi: v2PairAbi, functionName: "factory" }).catch(() => null);
  const dex = factory ? chain.dexes.find((d) => d.factory.toLowerCase() === factory.toLowerCase()) : undefined;
  const indexed = await prisma.pool.findUnique({ where: { chainId_address: { chainId: chain.id, address: address.toLowerCase() } } });
  const events = indexed
    ? await prisma.poolEvent.findMany({ where: { poolId: indexed.id }, orderBy: [{ blockNumber: "desc" }, { logIndex: "desc" }], take: 100 })
    : [];
  return ok({
    chain: { id: chain.id, slug: chain.slug, name: chain.name },
    address,
    kind,
    factory: factory ? getAddress(factory) : null,
    dex: dex ? { id: dex.id, name: dex.name, verified: true } : null,
    token0: m0,
    token1: m1,
    reserves,
    v3,
    spotPrice0In1: reserves && reserves.r0 > 0 && kind === "uniswap-v2" ? reserves.r1 / reserves.r0 : null,
    indexed: !!indexed,
    events,
  });
});
