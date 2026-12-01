"use client";
import { useQuery } from "@tanstack/react-query";
import { erc20Abi, type Address } from "viem";
import { useAccount, useBalance, useChainId, useReadContract, useReadContracts } from "wagmi";
import { registryAbi, settlementAbi, vaultAbi, networkStatus } from "@darkpool/chain";
import { api, type ApiConfig, type RefCandles, type StatsResponse, type TradeRow } from "./api";
import { deploymentFor, marketTokens } from "./deployments";

export function useDeployment() {
  const chainId = useChainId();
  const dep = deploymentFor(chainId);
  return { chainId, dep, tokens: marketTokens(chainId), status: networkStatus(chainId) };
}

export function useMatcher() {
  const { dep } = useDeployment();
  return useReadContract({
    address: dep?.registry, abi: registryAbi, functionName: "current",
    query: { enabled: Boolean(dep), refetchInterval: 30_000 },
  }) as { data?: { signer: Address; encryptionKey: `0x${string}`; measurement: `0x${string}`; mode: number; activatedAt: bigint }; isLoading: boolean; error: Error | null };
}

export const TRUST_MODE = ["None", "Operator-trusted", "Attested"] as const;

export function useProtocolParams() {
  const { dep } = useDeployment();
  return useReadContracts({
    contracts: dep ? [
      { address: dep.settlement, abi: settlementAbi, functionName: "feeBps" },
      { address: dep.settlement, abi: settlementAbi, functionName: "paused" },
      { address: dep.settlement, abi: settlementAbi, functionName: "lastBatchId", args: [dep.marketWhypeUsdc] },
    ] : [],
    query: { enabled: Boolean(dep), refetchInterval: 15_000 },
  });
}

/** Wallet + vault balances for the market's tokens. All values read from chain. */
export function useBalances() {
  const { address } = useAccount();
  const { dep, tokens } = useDeployment();
  const native = useBalance({ address, query: { enabled: Boolean(address), refetchInterval: 10_000 } });
  const reads = useReadContracts({
    contracts: address && tokens ? [
      { address: tokens.base.address, abi: erc20Abi, functionName: "balanceOf", args: [address] },
      { address: tokens.quote.address, abi: erc20Abi, functionName: "balanceOf", args: [address] },
      ...(dep ? [
        { address: dep.vault, abi: vaultAbi, functionName: "balanceOf", args: [address, tokens.base.address] },
        { address: dep.vault, abi: vaultAbi, functionName: "balanceOf", args: [address, tokens.quote.address] },
      ] : []),
    ] as never : [],
    query: { enabled: Boolean(address && tokens), refetchInterval: 8_000 },
  });
  const data = reads.data as { status: string; result?: unknown }[] | undefined;
  const v = (i: number) => (data?.[i]?.status === "success" ? (data[i]!.result as bigint) : undefined);
  return {
    native: native.data?.value,
    walletBase: v(0), walletQuote: v(1), vaultBase: dep ? v(2) : undefined, vaultQuote: dep ? v(3) : undefined,
    isLoading: reads.isLoading, refetch: () => { void reads.refetch(); void native.refetch(); },
  };
}

/** Total tokens held by the vault (public on-chain TVL). */
export function useVaultTvl() {
  const { dep, tokens } = useDeployment();
  return useReadContracts({
    contracts: dep && tokens ? [
      { address: tokens.base.address, abi: erc20Abi, functionName: "balanceOf", args: [dep.vault] },
      { address: tokens.quote.address, abi: erc20Abi, functionName: "balanceOf", args: [dep.vault] },
    ] : [],
    query: { enabled: Boolean(dep), refetchInterval: 20_000 },
  });
}

export function useApiConfig() {
  return useQuery({ queryKey: ["api-config"], queryFn: () => api.get<ApiConfig>("/v1/config"), refetchInterval: 30_000, retry: 0 });
}

/** API-derived data is only shown when the API serves the chain the app is currently on. */
function useApiMatchesChain() {
  const chainId = useChainId();
  const cfg = useApiConfig();
  return cfg.data?.chainId === chainId;
}

export function useStats() {
  const ok = useApiMatchesChain();
  return useQuery({ queryKey: ["stats"], queryFn: () => api.get<StatsResponse>("/v1/stats"), refetchInterval: 15_000, retry: 0, enabled: ok, select: (d) => (ok ? d : undefined) });
}

export function useTrades() {
  const ok = useApiMatchesChain();
  return useQuery({ queryKey: ["trades"], queryFn: () => api.get<{ trades: TradeRow[] }>("/v1/trades"), refetchInterval: 5_000, retry: 0, enabled: ok, select: (d) => (ok ? d : undefined) });
}

export function useReference(interval: string) {
  return useQuery({ queryKey: ["ref", interval], queryFn: () => api.get<RefCandles>(`/v1/reference/candles?interval=${interval}`), refetchInterval: 30_000, retry: 0 });
}
