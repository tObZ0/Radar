"use client";
import { useAccountCtx } from "./providers";
import { Empty } from "./ui";

export function NeedWallet({ what, signIn, children }: { what: string; signIn?: boolean; children: (address: `0x${string}`) => React.ReactNode }) {
  const a = useAccountCtx();
  if (!a.address) return <Empty title={`Connect a wallet to see ${what}`}><button className="btn btn-primary mt-3" onClick={() => a.setConnectOpen(true)}>Connect wallet</button></Empty>;
  if (signIn && !a.signedIn) return <Empty title={`Sign in to see ${what}`}>Your wallet signs a short message. It costs nothing.<br /><button className="btn btn-primary mt-3" onClick={() => a.ensureSession().catch(() => {})}>Sign in</button></Empty>;
  return <>{children(a.address)}</>;
}
