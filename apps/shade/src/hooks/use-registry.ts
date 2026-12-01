"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { size, type Address, type Hex } from "viem";
import { useChainId, usePublicClient, useWriteContract } from "wagmi";
import { SCHEME_ID_SECP256K1, erc6538RegistryAbi } from "@shade/stealth";
import { networkByChainId, primaryNetwork } from "@/config";
import { useProtocolStatus } from "./use-protocol-status";

/** ERC-6538 entry of `owner` on the active network. `null` = nothing registered. */
export function useRegistryEntry(owner: Address | undefined) {
  const chainId = useChainId();
  const network = networkByChainId(chainId) ?? primaryNetwork;
  const client = usePublicClient({ chainId: network.chain.id });
  const { data: status } = useProtocolStatus(network);
  return useQuery({
    queryKey: ["registry", network.chain.id, owner],
    enabled: !!owner && !!client && !!status?.canUseRegistry && !!network.registry,
    queryFn: async () => {
      const bytes = (await client!.readContract({
        address: network.registry!.address,
        abi: erc6538RegistryAbi,
        functionName: "stealthMetaAddressOf",
        args: [owner!, SCHEME_ID_SECP256K1],
      })) as Hex;
      return size(bytes) === 0 ? null : bytes;
    },
  });
}

export function usePublishToRegistry() {
  const chainId = useChainId();
  const network = networkByChainId(chainId) ?? primaryNetwork;
  const client = usePublicClient({ chainId: network.chain.id });
  const { writeContractAsync } = useWriteContract();
  const qc = useQueryClient();
  const [state, setState] = useState<{ status: "idle" | "signing" | "confirming" | "done" | "error"; hash?: Hex; error?: string }>({ status: "idle" });

  async function publish(metaHex: Hex) {
    if (!network.registry) throw new Error("No registry on this network");
    try {
      setState({ status: "signing" });
      const hash = await writeContractAsync({
        chainId: network.chain.id,
        address: network.registry.address,
        abi: erc6538RegistryAbi,
        functionName: "registerKeys",
        args: [SCHEME_ID_SECP256K1, metaHex],
      });
      setState({ status: "confirming", hash });
      const receipt = await client!.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Registration transaction reverted");
      setState({ status: "done", hash });
      await qc.invalidateQueries({ queryKey: ["registry"] });
    } catch (e) {
      const msg = e instanceof Error ? e.message.split("\n")[0]! : String(e);
      setState({ status: "error", error: /rejected|denied/i.test(msg) ? "Transaction was rejected." : msg });
    }
  }
  return { ...state, publish, network };
}
