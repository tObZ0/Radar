"use client";

import { useChainId } from "wagmi";
import { networkByChainId, primaryNetwork, type ShadeNetwork } from "@/config";

/** The SHADE network matching the active chain (wallet chain when connected). */
export function useActiveNetwork(): ShadeNetwork {
  return networkByChainId(useChainId()) ?? primaryNetwork;
}
