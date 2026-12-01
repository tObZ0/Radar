"use client";

import { useQuery } from "@tanstack/react-query";
import { isAddress, type Address } from "viem";
import { usePublicClient } from "wagmi";
import { erc20Abi } from "@shade/stealth";

export interface TokenInfo {
  address: Address;
  name: string;
  symbol: string;
  decimals: number;
}

/** ERC-20 metadata read straight from the contract (no token lists, nothing assumed). */
export function useTokenInfo(chainId: number, address: string | undefined) {
  const client = usePublicClient({ chainId });
  const valid = !!address && isAddress(address);
  return useQuery({
    queryKey: ["token", chainId, address?.toLowerCase()],
    enabled: valid && !!client,
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<TokenInfo> => {
      const a = address as Address;
      const code = await client!.getCode({ address: a });
      if (!code || code === "0x") throw new Error("No contract at this address");
      const [name, symbol, decimals] = await Promise.all([
        client!.readContract({ address: a, abi: erc20Abi, functionName: "name" }),
        client!.readContract({ address: a, abi: erc20Abi, functionName: "symbol" }),
        client!.readContract({ address: a, abi: erc20Abi, functionName: "decimals" }),
      ]).catch(() => {
        throw new Error("This contract does not look like an ERC-20 token");
      });
      return { address: a, name, symbol, decimals: Number(decimals) };
    },
  });
}

export function useBalances(chainId: number, owner: Address | undefined, token?: Address) {
  const client = usePublicClient({ chainId });
  return useQuery({
    queryKey: ["balances", chainId, owner, token],
    enabled: !!owner && !!client,
    refetchInterval: 15_000,
    queryFn: async () => {
      const [native, tokenBal] = await Promise.all([
        client!.getBalance({ address: owner! }),
        token ? client!.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner!] }) : Promise.resolve(undefined),
      ]);
      return { native, token: tokenBal };
    },
  });
}
