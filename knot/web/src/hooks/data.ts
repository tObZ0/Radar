import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { erc20Abi, parseEventLogs, type Address, type Hex, type PublicClient } from "viem";
import { usePublicClient } from "wagmi";
import { knotFactoryAbi, knotHookAbi, knotLensAbi, knotRouterAbi } from "../abi";
import { chain, deployment } from "../config";

export const REFRESH = 10_000;

export function useClient(): PublicClient {
  return usePublicClient({ chainId: chain.id }) as PublicClient;
}

export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ------------------------------------------------------------------ deployment

/** Confirms that the configured addresses really hold the contracts, instead of trusting them. */
export function useDeployment() {
  const client = useClient();
  return useQuery({
    queryKey: ["deployment", chain.id, deployment],
    enabled: !!deployment,
    staleTime: Infinity,
    queryFn: async () => {
      const [factoryCode, routerCode, lensCode] = await Promise.all(
        [deployment!.factory, deployment!.router, deployment!.lens].map((address) => client.getCode({ address })),
      );
      return { live: !!factoryCode && !!routerCode && !!lensCode };
    },
  });
}

// ------------------------------------------------------------------ tokens

export type Token = { address: Address; name: string; symbol: string; decimals: number };

export function useToken(address: Address | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["token", chain.id, address],
    enabled: !!address,
    staleTime: Infinity,
    queryFn: async (): Promise<Token> => {
      const c = { address: address!, abi: erc20Abi } as const;
      if (!(await client.getCode({ address: address! }))) {
        throw new Error(`There is no contract at this address on ${chain.name}.`);
      }
      try {
        const [symbol, decimals, name] = await Promise.all([
          client.readContract({ ...c, functionName: "symbol" }),
          client.readContract({ ...c, functionName: "decimals" }),
          client.readContract({ ...c, functionName: "name" }).catch(() => ""),
        ]);
        return { address: address!, name: name.slice(0, 60), symbol: symbol.slice(0, 16), decimals };
      } catch {
        throw new Error("This contract does not answer like an ERC-20 token.");
      }
    },
  });
}

/** Balances of the connected account, plus how much of the token the router may spend. */
export function useBalances(account: Address | undefined, token: Address | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["balances", chain.id, account, token],
    enabled: !!account && !!token && !!deployment,
    refetchInterval: REFRESH,
    queryFn: async () => {
      const c = { address: token!, abi: erc20Abi } as const;
      const [eth, balance, allowance] = await Promise.all([
        client.getBalance({ address: account! }),
        client.readContract({ ...c, functionName: "balanceOf", args: [account!] }),
        client.readContract({ ...c, functionName: "allowance", args: [account!, deployment!.router] }),
      ]);
      return { eth, token: balance, allowance };
    },
  });
}

// ------------------------------------------------------------------ knots

const PAGE = 20n;

function readKnots(client: PublicClient, offset: bigint) {
  return client.readContract({
    address: deployment!.lens, abi: knotLensAbi, functionName: "getKnots", args: [offset, PAGE],
  });
}
export type KnotView = Awaited<ReturnType<typeof readKnots>>[1][number];
export type PoolView = KnotView["poolA"];
export type PoolKey = PoolView["key"];

export function useKnots(enabled = true) {
  const client = useClient();
  return useInfiniteQuery({
    queryKey: ["knots", chain.id],
    enabled: !!deployment && enabled,
    refetchInterval: REFRESH,
    initialPageParam: 0n,
    queryFn: async ({ pageParam }) => {
      const [count, knots] = await readKnots(client, pageParam);
      return { count, knots, next: pageParam + PAGE };
    },
    getNextPageParam: (last) => (last.next < last.count ? last.next : undefined),
  });
}

export function useKnot(address: Address | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["knot", chain.id, address],
    enabled: !!deployment && !!address,
    refetchInterval: REFRESH,
    queryFn: () =>
      client.readContract({ address: deployment!.lens, abi: knotLensAbi, functionName: "getKnot", args: [address!] }),
  });
}

/** Existing hookless ETH/token pools, by fee tier. */
export function useStandardPools(token: Address | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["standardPools", chain.id, token],
    enabled: !!deployment && !!token,
    queryFn: async () => {
      const pools = await Promise.all(
        [100, 500, 3000, 10_000].map((fee) =>
          client.readContract({
            address: deployment!.lens, abi: knotLensAbi, functionName: "getStandardPool", args: [token!, fee],
          }),
        ),
      );
      return pools.filter((p) => p.sqrtPriceX96 > 0n);
    },
  });
}

// ------------------------------------------------------------------ history

export type Crossing = {
  kind: "crossed" | "held";
  hash: Hex;
  logIndex: number;
  block: bigint;
  time: bigint;
  swapSize: bigint;
  feeTaken: bigint;
  ethSpent: bigint;
  amountBought: bigint;
  liquidityAdded: bigint;
  previous: bigint;
};

export function readCrossings(logs: Parameters<typeof parseEventLogs>[0]["logs"]): Crossing[] {
  return parseEventLogs({ abi: knotHookAbi, eventName: ["Crossed", "FeeHeld"], logs }).map((log) => {
    const crossed = log.eventName === "Crossed" ? log.args : undefined;
    return {
      kind: crossed ? "crossed" : "held",
      hash: log.transactionHash!,
      logIndex: log.logIndex!,
      block: log.blockNumber!,
      time: log.args.time,
      swapSize: log.args.swapSize,
      feeTaken: log.args.feeTaken,
      ethSpent: crossed?.ethSpent ?? 0n,
      amountBought: crossed?.amountBought ?? 0n,
      liquidityAdded: crossed?.liquidityAdded ?? 0n,
      previous: log.args.previousEventBlock,
    };
  });
}

/**
 * Crossing history from events, newest first. Public RPCs limit how many blocks one log query may
 * span (1,000 on Ink), so instead of scanning, this follows the block pointer in each event.
 */
export function useHistory(knot: Address, lastEventBlock: bigint) {
  const client = useClient();
  return useInfiniteQuery({
    queryKey: ["history", chain.id, knot, lastEventBlock.toString()],
    initialPageParam: lastEventBlock,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const items: Crossing[] = [];
      let block = pageParam;
      for (let i = 0; i < 10 && block > 0n; i++) {
        const logs = await client.getLogs({ address: knot, fromBlock: block, toBlock: block });
        const found = readCrossings(logs).sort((a, b) => a.logIndex - b.logIndex);
        if (!found.length) throw new Error(`The RPC returned no events for block ${block}, where one is expected.`);
        items.push(...found.toReversed());
        block = found[0].previous;
      }
      return { items, next: block };
    },
    getNextPageParam: (last) => (last.next > 0n ? last.next : undefined),
  });
}

// ------------------------------------------------------------------ router

export function useQuote(key: PoolKey | undefined, buyToken: boolean, amountIn: bigint | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["quote", chain.id, key?.hooks, key?.currency1, buyToken, amountIn?.toString()],
    enabled: !!deployment && !!key && !!amountIn,
    refetchInterval: REFRESH,
    queryFn: async () => {
      const { result } = await client.simulateContract({
        address: deployment!.router, abi: knotRouterAbi, functionName: "quoteExactIn", args: [key!, buyToken, amountIn!],
      });
      return result;
    },
  });
}

export function useMyLiquidity(key: PoolKey, account: Address | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["myLiquidity", chain.id, key.hooks, key.currency1, key.fee, account],
    enabled: !!deployment && !!account,
    refetchInterval: REFRESH,
    queryFn: () =>
      client.readContract({
        address: deployment!.router, abi: knotRouterAbi, functionName: "liquidityOf", args: [key, account!],
      }),
  });
}

export type Position = { knot: Address; side: "a" | "b"; pool: PoolView; liquidity: bigint };

/** The account's router positions across the newest 100 knots. A pool B shared by knots is listed once. */
export function usePositions(account: Address | undefined) {
  const client = useClient();
  return useQuery({
    queryKey: ["positions", chain.id, account],
    enabled: !!deployment && !!account,
    refetchInterval: REFRESH,
    queryFn: async () => {
      const limit = 100n;
      const pools = new Map<Hex, Omit<Position, "liquidity">>();
      let total = 0n;
      for (let offset = 0n; offset < limit; offset += PAGE) {
        const [count, knots] = await readKnots(client, offset);
        total = count;
        for (const k of knots) {
          pools.set(k.poolA.id, { knot: k.knot, side: "a", pool: k.poolA });
          if (!pools.has(k.poolB.id)) pools.set(k.poolB.id, { knot: k.knot, side: "b", pool: k.poolB });
        }
        if (offset + PAGE >= count) break;
      }
      const all = await Promise.all(
        [...pools.values()].map(async (p): Promise<Position> => ({
          ...p,
          liquidity: await client.readContract({
            address: deployment!.router, abi: knotRouterAbi, functionName: "liquidityOf", args: [p.pool.key, account!],
          }),
        })),
      );
      return { positions: all.filter((p) => p.liquidity > 0n), truncated: total > limit };
    },
  });
}

/** Search in slices so that no single eth_call runs into the RPC's gas cap. */
export async function mineSalt(client: PublicClient, creator: Address): Promise<Hex> {
  // Start at a random point, so that a second knot by the same creator does not retry used salts.
  const words = crypto.getRandomValues(new Uint32Array(4));
  let start = words.reduce((n, w) => (n << 32n) | BigInt(w), 0n);
  const step = 20_000n;
  for (let i = 0; i < 20; i++, start += step) {
    const [found, salt] = await client.readContract({
      address: deployment!.factory, abi: knotFactoryAbi, functionName: "mineSalt", args: [creator, start, step],
    });
    if (found) return salt;
  }
  throw new Error("No valid hook address was found. Try again.");
}
