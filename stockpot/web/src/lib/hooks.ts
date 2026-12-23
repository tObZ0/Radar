"use client";

import { useMemo } from "react";
import { useAccount, useReadContract, useReadContracts } from "wagmi";
import type { Address } from "viem";
import { launchpadAbi, registryAbi, tokenAbi, vaultAbi } from "@stockpot/abi";
import { contracts } from "./config";
import { decodeMetadata, type ProjectMetadata } from "./metadata";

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
  /** ETH settled from the pot to the ZEC payout desk, all rounds */
  settled?: bigint;
  rounds?: bigint;
  /** ZEC paid to holders' shielded addresses, in zatoshi (from the desk's on-chain receipts) */
  zecPaidZat?: bigint;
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
    { address: v, abi: vaultAbi, functionName: "totalSettledEth", args: [a] },
    { address: v, abi: vaultAbi, functionName: "roundCount", args: [a] },
    { address: v, abi: vaultAbi, functionName: "totalZecPaidZat", args: [a] },
  ] as const;
}

function toSummary(address: Address, r: readonly { result?: unknown }[]): TokenSummary {
  return {
    address,
    name: (r[0]?.result as string) ?? "…",
    symbol: (r[1]?.result as string) ?? "…",
    meta: decodeMetadata(r[2]?.result as string | undefined),
    launch: r[3]?.result as TokenSummary["launch"],
    pot: r[4]?.result as bigint | undefined,
    settled: r[5]?.result as bigint | undefined,
    rounds: r[6]?.result as bigint | undefined,
    zecPaidZat: r[7]?.result as bigint | undefined,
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

/** The connected wallet's shielded-address registration (only ciphertext is on-chain) and the desk's public key. */
export function useShieldedRegistration() {
  const { address } = useAccount();
  const reg = contracts.registry;
  const r = useReadContracts({
    contracts: [
      { address: reg!, abi: registryAbi, functionName: "encryptionKey" },
      { address: reg!, abi: registryAbi, functionName: "keyVersion" },
      { address: reg!, abi: registryAbi, functionName: "entryOf", args: [address!] },
    ],
    query: { enabled: !!reg && !!address },
  });
  const key = r.data?.[0]?.result as `0x${string}` | undefined;
  const keyVersion = r.data?.[1]?.result as number | undefined;
  const entry = r.data?.[2]?.result as { sealedAddress: `0x${string}`; keyVersion: number; updatedAt: bigint } | undefined;
  const registered = !!entry && entry.updatedAt > 0n;
  return {
    address,
    deskKey: key && key !== "0x" ? key : undefined,
    keyVersion,
    registered,
    /** registered under an older desk key: the holder should enter the address again */
    stale: registered && keyVersion !== undefined && entry!.keyVersion !== keyVersion,
    updatedAt: registered ? entry!.updatedAt : undefined,
    isLoading: r.isLoading,
    refetch: r.refetch,
  };
}
