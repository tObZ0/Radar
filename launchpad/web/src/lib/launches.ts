"use client";
import { useQuery } from "@tanstack/react-query";
import { erc20Abi, parseAbiItem, type Address } from "viem";
import { launchPairAbi, launchpadAbi, shieldedPoolAbi } from "@nocturne/sdk";
import { publicClient } from "./client";
import { config } from "./config";

export const STATUS = ["None", "Locked", "Released", "Slashed"] as const;

export interface LaunchView {
  id: bigint;
  token: Address;
  pair: Address;
  identity: Address;
  payout: Address;
  pool: Address;
  nullifier: bigint;
  bondAmount: bigint;
  liquidityNative: bigint;
  liquidityTokens: bigint;
  lpShares: bigint;
  devAllocation: bigint;
  createdAt: bigint;
  unlockAt: bigint;
  status: number;
  name: string;
  symbol: string;
  totalSupply: bigint;
  reserveToken: bigint;
  reserveNative: bigint;
  poolDenomination: bigint;
}

type RawLaunch = Omit<LaunchView, "id" | "name" | "symbol" | "totalSupply" | "reserveToken" | "reserveNative" | "poolDenomination">;

async function loadLaunches(ids: bigint[]): Promise<LaunchView[]> {
  const d = config.deployment!;
  if (ids.length === 0) return [];
  const raws = (await publicClient.multicall({
    contracts: ids.map((id) => ({ address: d.launchpad, abi: launchpadAbi, functionName: "getLaunch", args: [id] }) as const),
    allowFailure: false,
  })) as unknown as RawLaunch[];
  const extra = await publicClient.multicall({
    contracts: raws.flatMap((l) => [
      { address: l.token, abi: erc20Abi, functionName: "name" },
      { address: l.token, abi: erc20Abi, functionName: "symbol" },
      { address: l.token, abi: erc20Abi, functionName: "totalSupply" },
      { address: l.pair, abi: launchPairAbi, functionName: "reserveToken" },
      { address: l.pair, abi: launchPairAbi, functionName: "reserveNative" },
      { address: l.pool, abi: shieldedPoolAbi, functionName: "denomination" },
    ]),
    allowFailure: false,
  });
  return raws.map((l, i) => {
    const x = extra.slice(i * 6, i * 6 + 6) as [string, string, bigint, bigint, bigint, bigint];
    return {
      ...l,
      id: ids[i]!,
      name: x[0],
      symbol: x[1],
      totalSupply: x[2],
      reserveToken: x[3],
      reserveNative: x[4],
      poolDenomination: x[5],
    };
  });
}

export function useLaunches() {
  return useQuery({
    queryKey: ["launches"],
    enabled: !!config.deployment,
    queryFn: async () => {
      const d = config.deployment!;
      const count = (await publicClient.readContract({ address: d.launchpad, abi: launchpadAbi, functionName: "launchCount" })) as bigint;
      const ids = Array.from({ length: Number(count) }, (_, i) => BigInt(i)).reverse();
      return loadLaunches(ids);
    },
  });
}

export function useLaunch(id: bigint | null) {
  return useQuery({
    queryKey: ["launch", id?.toString()],
    enabled: !!config.deployment && id !== null,
    queryFn: async () => (await loadLaunches([id!]))[0] ?? null,
  });
}

export function useIdentityLaunches(identity: Address | null) {
  return useQuery({
    queryKey: ["identity-launches", identity],
    enabled: !!config.deployment && !!identity,
    queryFn: async () => {
      const ids = (await publicClient.readContract({
        address: config.deployment!.launchpad,
        abi: launchpadAbi,
        functionName: "launchesByIdentity",
        args: [identity!],
      })) as bigint[];
      return loadLaunches([...ids].reverse());
    },
  });
}

const LAUNCH_EVENT = parseAbiItem(
  "event LaunchCreated(uint256 indexed launchId, address indexed token, address indexed identity, address pair, address pool, uint256 nullifier, uint256 bondAmount, uint256 liquidityNative, uint256 liquidityTokens, uint256 devAllocation, uint64 unlockAt)",
);

/** The launch transaction for a given launch id, found from the LaunchCreated event. */
export function useLaunchTx(id: bigint | null) {
  return useQuery({
    queryKey: ["launch-tx", id?.toString()],
    enabled: !!config.deployment && id !== null,
    queryFn: async () => {
      const d = config.deployment!;
      const latest = await publicClient.getBlockNumber();
      const step = 50_000n;
      for (let start = BigInt(d.startBlock); start <= latest; start += step) {
        const end = start + step - 1n > latest ? latest : start + step - 1n;
        const logs = await publicClient.getLogs({ address: d.launchpad, event: LAUNCH_EVENT, args: { launchId: id! }, fromBlock: start, toBlock: end });
        if (logs[0]) {
          const tx = await publicClient.getTransaction({ hash: logs[0].transactionHash! });
          return { hash: logs[0].transactionHash!, block: logs[0].blockNumber!, from: tx.from };
        }
      }
      return null;
    },
  });
}

export interface PoolView {
  address: Address;
  denomination: bigint;
  size: bigint;
  balance: bigint;
}

export function usePools() {
  return useQuery({
    queryKey: ["pools"],
    enabled: !!config.deployment,
    refetchInterval: 15_000,
    queryFn: async (): Promise<PoolView[]> => {
      const pools = config.deployment!.pools;
      const r = await publicClient.multicall({
        contracts: pools.flatMap((p) => [
          { address: p, abi: shieldedPoolAbi, functionName: "denomination" },
          { address: p, abi: shieldedPoolAbi, functionName: "size" },
        ]),
        allowFailure: false,
      });
      const balances = await Promise.all(pools.map((p) => publicClient.getBalance({ address: p })));
      return pools.map((p, i) => ({ address: p, denomination: r[i * 2] as bigint, size: r[i * 2 + 1] as bigint, balance: balances[i]! }));
    },
  });
}

export function useProtocolParams() {
  return useQuery({
    queryKey: ["params"],
    enabled: !!config.deployment,
    staleTime: Infinity,
    queryFn: async () => {
      const a = config.deployment!.launchpad;
      const fns = ["minBondBps", "minLiquidityBps", "minLockDuration", "maxLockDuration", "MAX_DEV_ALLOCATION_BPS", "SLASH_TO_HOLDERS_BPS"] as const;
      const r = await publicClient.multicall({
        contracts: fns.map((f) => ({ address: a, abi: launchpadAbi, functionName: f }) as const),
        allowFailure: false,
      });
      return {
        minBondBps: Number(r[0]),
        minLiquidityBps: Number(r[1]),
        minLock: BigInt(r[2] as bigint),
        maxLock: BigInt(r[3] as bigint),
        maxDevBps: Number(r[4]),
        slashToHoldersBps: Number(r[5]),
      };
    },
  });
}
