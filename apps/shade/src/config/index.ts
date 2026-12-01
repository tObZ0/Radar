import { parsePublicEnv, rawPublicEnv } from "./env";
import { buildNetworks, defaultNetwork, type ShadeNetwork } from "./networks";

export const publicEnv = parsePublicEnv(rawPublicEnv);
export const networks: readonly ShadeNetwork[] = buildNetworks(publicEnv);
export const primaryNetwork: ShadeNetwork = defaultNetwork([...networks], publicEnv);

export function networkByChainId(chainId: number | undefined): ShadeNetwork | undefined {
  return networks.find((n) => n.chain.id === chainId);
}

export type { ShadeNetwork, ProtocolContract } from "./networks";
