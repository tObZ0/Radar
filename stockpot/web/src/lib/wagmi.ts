import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { chain } from "./config";

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: [injected()],
  transports: { [chain.id]: http() } as Record<number, ReturnType<typeof http>>,
  ssr: true,
});
