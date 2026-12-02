import { createConfig, http } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import { SUPPORTED_CHAINS, elysiumMainnet, elysiumTestnet, hyperEvm, hyperEvmTestnet } from "./chains";

const wc = process.env.NEXT_PUBLIC_WC_PROJECT_ID;

export const wagmiConfig = createConfig({
  chains: SUPPORTED_CHAINS,
  connectors: [injected(), ...(wc ? [walletConnect({ projectId: wc, showQrModal: true })] : [])],
  transports: {
    [elysiumMainnet.id]: http(),
    [elysiumTestnet.id]: http(),
    [hyperEvmTestnet.id]: http(),
    [hyperEvm.id]: http(),
  },
  ssr: true,
});
