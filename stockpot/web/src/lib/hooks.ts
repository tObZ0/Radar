"use client";

import { useMemo } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import type { Address } from "viem";
import { launchpadAbi, tokenAbi, vaultAbi } from "@stockpot/abi";
import { contracts } from "./config";
import { decodeMetadata, type ProjectMetadata } from "./metadata";

export interface AssetInfo {
  address: Address;
  symbol: string;
  enabled: boolean;
}

export function useAssets() {
  const vault = contracts.vault;
  const list = useReadContract({ address: vault, abi: vaultAbi, functionName: "listedAssets", query: { enabled: !!vault } });
  const configs = useReadContracts({
    contracts: (list.data ?? []).map((a) => ({ address: vault!, abi: vaultAbi, functionName: "assetConfig" as const, args: [a] as const })),
    query: { enabled: !!list.data?.length },
  });
  const assets: AssetInfo[] = useMemo(
    () =>
      (list.data ?? []).map((address, i) => {
        const c = configs.data?.[i]?.result;
        return { address, symbol: c?.symbol ?? "…", enabled: c?.enabled ?? false };
      }),
    [list.data, configs.data],
  );
  return { assets, symbolOf: (a: string) => assets.find((x) => x.address.toLowerCase() === a.toLowerCase())?.symbol ?? "?", isLoading: list.isLoading };
}

export function useFees() {
  const pad = contracts.launchpad;
  const r = useReadContracts({
    contracts: [
      { address: pad!, abi: launchpadAbi, functionName: "feeBps" },
      { address: pad!, abi: launchpadAbi, functionName: "feeSplit" },
    ],
    query: { enabled: !!pad },
  });
  const feeBps = r.data?.[0]?.result;
  const split = r.data?.[1]?.result;
  return {
    feeBps: feeBps ?? 100,
    split: split ? { holders: split[0], treasury: split[1], platform: split[2], protocol: split[3] } : { holders: 5000, treasury: 2000, platform: 2000, protocol: 1000 },
  };
}

export interface TokenSummary {
  address: Address;
  name: string;
  symbol: string;
  meta: ProjectMetadata | null;
  launch?: {
    creator: Address;
    treasury: Address;
    vesting: Address;
    createdAt: bigint;
    migrated: boolean;
    virtualEth: bigint;
    virtualToken: bigint;
    curveSupply: bigint;
    tokensSold: bigint;
    realEth: bigint;
  };
  pot?: bigint;
  distributed?: bigint;
  rounds?: bigint;
  basket?: { assets: readonly Address[]; weights: readonly number[] };
}

const FIELDS = 8;

function tokenCalls(a: Address) {
  const v = contracts.vault!;
  const p = contracts.launchpad!;
  return [
    { address: a, abi: tokenAbi, functionName: "name" },
    { address: a, abi: tokenAbi, functionName: "symbol" },
    { address: a, abi: tokenAbi, functionName: "metadataURI" },
    { address: p, abi: launchpadAbi, functionName: "launchOf", args: [a] },
    { address: v, abi: vaultAbi, functionName: "potBalance", args: [a] },
    { address: v, abi: vaultAbi, functionName: "totalDistributedEth", args: [a] },
    { address: v, abi: vaultAbi, functionName: "roundCount", args: [a] },
    { address: v, abi: vaultAbi, functionName: "portfolioOf", args: [a] },
  ] as const;
}

function toSummary(address: Address, r: readonly { result?: unknown }[]): TokenSummary {
  const basket = r[7]?.result as readonly [readonly Address[], readonly number[]] | undefined;
  return {
    address,
    name: (r[0]?.result as string) ?? "…",
    symbol: (r[1]?.result as string) ?? "…",
    meta: decodeMetadata(r[2]?.result as string | undefined),
    launch: r[3]?.result as TokenSummary["launch"],
    pot: r[4]?.result as bigint | undefined,
    distributed: r[5]?.result as bigint | undefined,
    rounds: r[6]?.result as bigint | undefined,
    basket: basket ? { assets: basket[0], weights: basket[1] } : undefined,
  };
}

export function useTokenList(limit = 48) {
  const pad = contracts.launchpad;
  const page = useReadContract({ address: pad, abi: launchpadAbi, functionName: "tokensPage", args: [0n, BigInt(limit)], query: { enabled: !!pad } });
  const addrs = page.data ?? [];
  const details = useReadContracts({ contracts: addrs.flatMap((a) => tokenCalls(a)), query: { enabled: addrs.length > 0 } });
  const tokens = useMemo(
    () => addrs.map((a, i) => toSummary(a, details.data?.slice(i * FIELDS, (i + 1) * FIELDS) ?? [])),
    [addrs, details.data],
  );
  return { tokens, isLoading: page.isLoading || details.isLoading, error: page.error };
}

export function useToken(address: Address) {
  const r = useReadContracts({ contracts: [...tokenCalls(address)], query: { enabled: !!contracts.launchpad } });
  return { token: r.data ? toSummary(address, r.data) : undefined, isLoading: r.isLoading, refetch: r.refetch, error: r.error };
}
