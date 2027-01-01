"use client";
import { Wallet } from "lucide-react";
import { useState } from "react";
import { useAccount, useConnect, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Facts, Notice, Panel } from "@/components/ui/panel";
import { xlayerMainnet, xlayerTestnet } from "@/lib/xlayer/chains";
import { explainTxError } from "@/lib/xlayer/verifier";

const names: Record<number, string> = { [xlayerTestnet.id]: xlayerTestnet.name, [xlayerMainnet.id]: xlayerMainnet.name, 1: "Ethereum" };

export function WalletPanel() {
  const { address, chainId, connector, status } = useAccount();
  const connectors = useConnectors();
  const { connectAsync, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const [error, setError] = useState<string | null>(null);
  const attempt = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(explainTxError(e).message);
    }
  };

  return (
    <Panel className="space-y-4">
      <h2 className="text-lg font-semibold">1. Wallet</h2>
      {status === "connected" && address ? (
        <>
          <Facts
            rows={[
              ["Wallet", connector?.name ?? "Unknown"],
              ["Address", address],
              ["Network", `${(chainId && names[chainId]) ?? "Other network"} (chain ID ${chainId})`],
            ]}
          />
          {chainId !== xlayerTestnet.id && <Notice tone="warn" title="Wrong network">Recording a verification needs X Layer Testnet.</Notice>}
          <div className="flex flex-wrap gap-2">
            {chainId !== xlayerTestnet.id && (
              <Button size="sm" busy={switching} onClick={() => attempt(() => switchChainAsync({ chainId: xlayerTestnet.id }))}>Switch to X Layer Testnet</Button>
            )}
            <CopyButton value={address} label="Copy address" />
            <Button variant="secondary" size="sm" onClick={() => disconnect()}>Disconnect</Button>
          </div>
        </>
      ) : connectors.length === 0 ? (
        <Notice tone="info" title="No wallet found in this browser">
          Install an EVM wallet extension, such as OKX Wallet or MetaMask, then reload this page. Read-only verification works without one.
        </Notice>
      ) : (
        <>
          <p className="max-w-[62ch] text-sm leading-6 text-muted">The wallet only pays for and sends the transaction.</p>
          <div className="flex flex-wrap gap-2">
            {connectors.map((c) => (
              <Button key={c.uid} variant="secondary" disabled={connecting || status === "reconnecting"} onClick={() => attempt(() => connectAsync({ connector: c }))}>
                <Wallet aria-hidden="true" />Connect {c.name}
              </Button>
            ))}
          </div>
        </>
      )}
      {error && <Notice tone="error" live>{error}</Notice>}
      <p className="max-w-[62ch] text-[13px] leading-5 text-muted">Your wallet’s own signatures are ordinary ECDSA. Connecting it here does not make the account resistant to quantum attacks.</p>
    </Panel>
  );
}
