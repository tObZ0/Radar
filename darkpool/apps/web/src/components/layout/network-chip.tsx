"use client";
import { useAccount } from "wagmi";
import { Badge } from "../ui";
import { useDeployment } from "@/lib/hooks";

/** Always-visible label distinguishing LIVE-MAINNET / LIVE-TESTNET / DEV-MOCK and undeployed networks. */
export function NetworkChip() {
  const { isConnected } = useAccount();
  const { dep, status, chainId } = useDeployment();
  if (!isConnected) return null;
  if (!dep) return <Badge tone="warn" title={`DARKPOOL contracts are not deployed on chain ${chainId}`}>Not deployed</Badge>;
  if (status === "LIVE-MAINNET") return <Badge tone="buy">Mainnet</Badge>;
  if (status === "LIVE-TESTNET") return <Badge tone="accent">Testnet</Badge>;
  return <Badge tone="warn" title="Local development chain with mock tokens">Dev · mock</Badge>;
}
