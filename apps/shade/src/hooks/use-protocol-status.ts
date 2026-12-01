"use client";

import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import type { ShadeNetwork } from "@/config";
import { verifyProtocol } from "@/lib/protocol-status";

export function useProtocolStatus(network: ShadeNetwork) {
  const client = usePublicClient({ chainId: network.chain.id });
  return useQuery({
    queryKey: ["protocol-status", network.chain.id, network.announcer?.address, network.registry?.address],
    queryFn: () => verifyProtocol(network, client!),
    enabled: !!client,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}
