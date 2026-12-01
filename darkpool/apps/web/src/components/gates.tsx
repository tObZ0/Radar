"use client";
import { ConnectButton, useConnectModal } from "@rainbow-me/rainbowkit";
import { KeyRound, PlugZap, ShieldAlert, Wallet } from "lucide-react";
import { useAccount, useSwitchChain } from "wagmi";
import { deployedChainIds } from "@/lib/deployments";
import { useDeployment } from "@/lib/hooks";
import { usePrivateSession } from "@/lib/session";
import { Button, Empty } from "./ui";
import { elysium } from "@darkpool/chain";

/** Requires a connected wallet on a chain where DARKPOOL is deployed. */
export function ChainGate({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  const { isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { dep, chainId } = useDeployment();
  const { switchChain } = useSwitchChain();
  const deployed = deployedChainIds();
  if (!isConnected) {
    return (
      <Empty className={compact ? "py-6" : undefined} icon={<Wallet className="size-4" />} title="Connect a wallet" action={<Button variant="primary" onClick={openConnectModal}>Connect wallet</Button>}>
        MetaMask, Rabby and other browser wallets are supported{process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ? ", plus WalletConnect" : ""}.
      </Empty>
    );
  }
  if (!dep) {
    return (
      <Empty
        className={compact ? "py-6" : undefined}
        icon={<ShieldAlert className="size-4" />}
        title={chainId === elysium.id ? "DARKPOOL is not deployed on Elysium mainnet yet" : `DARKPOOL is not deployed on chain ${chainId}`}
        action={deployed.length ? <div className="flex flex-wrap justify-center gap-2">{deployed.map((id) => <Button key={id} size="sm" onClick={() => switchChain({ chainId: id })}>Switch to {id}</Button>)}</div> : <ConnectButton chainStatus="full" showBalance={false} />}
      >
        Contract addresses are pinned at build time from audited deployment files. Until a deployment exists for this network,
        trading is disabled here. Nothing is simulated.
      </Empty>
    );
  }
  return <>{children}</>;
}

/** Requires the wallet-derived view key (one signature, no transaction). */
export function UnlockGate({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  const { keys, unlock, unlocking, error } = usePrivateSession();
  if (keys) return <>{children}</>;
  return (
    <Empty
      className={compact ? "py-6" : undefined}
      icon={<KeyRound className="size-4" />}
      title="Unlock your private session"
      action={<Button variant="primary" loading={unlocking} onClick={() => void unlock()}>Sign to unlock</Button>}
    >
      Sign one message to derive your view key and history key in this browser. It is not a transaction and costs no gas.
      Keys stay in memory until you close the tab.
      {error && <span className="mt-2 block text-sell">{error}</span>}
    </Empty>
  );
}

export function ServiceDown({ what = "DARKPOOL services" }: { what?: string }) {
  return (
    <Empty icon={<PlugZap className="size-4" />} title={`${what} unreachable`}>
      The intake and status API did not respond. On-chain balances and withdrawals still work directly against the contracts.
    </Empty>
  );
}
