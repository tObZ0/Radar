"use client";

import { motion } from "framer-motion";
import { Fingerprint, KeyRound, ShieldCheck, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/states";
import { WalletButton } from "@/components/shell/wallet-button";
import { useIdentity } from "@/hooks/use-identity";
import type { UnlockedSession } from "@/lib/vault/session";

const stepLabel = { idle: "", signing: "Waiting for signature…", confirming: "Confirm once more to verify your wallet…", deriving: "Deriving keys…" };

export function UnlockPanel({ title = "Unlock your stealth identity", children }: { title?: string; children?: ReactNode }) {
  const { address, unlock, step, error, record, walletStatus } = useIdentity();
  const firstTime = !record?.deterministic;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="surface-raised relative mx-auto max-w-xl overflow-hidden p-8 md:p-10">
      <div aria-hidden className="absolute -top-24 -right-24 size-64 rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.08),transparent_70%)]" />
      <LogoMark className="size-11" />
      <h2 className="mt-6 font-display text-3xl leading-tight">{title}</h2>
      <p className="mt-3 text-sm leading-relaxed text-mist">
        {children ??
          "Your wallet signs a fixed message. This browser turns that signature into a spending key and a viewing key, held in memory only and wiped when you lock or close the tab."}
      </p>
      <ul className="mt-6 grid gap-3 text-sm text-silver">
        <li className="flex gap-3">
          <KeyRound className="mt-0.5 size-4 shrink-0 text-mist" /> No transaction, no gas. The same wallet always recreates the same identity.
        </li>
        <li className="flex gap-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-mist" />
          {firstTime ? "First time on this device: you will sign twice so SHADE can confirm your wallet signs deterministically." : "This wallet was verified on this device. One signature unlocks it."}
        </li>
      </ul>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {walletStatus !== "connected" || !address ? (
          <WalletButton />
        ) : (
          <Button size="lg" loading={step !== "idle"} onClick={() => unlock().catch(() => {})}>
            <Fingerprint className="size-4" /> {step === "idle" ? "Sign to unlock" : stepLabel[step]}
          </Button>
        )}
        {walletStatus !== "connected" && (
          <span className="inline-flex items-center gap-2 text-xs text-mist">
            <Wallet className="size-3.5" /> Connect the wallet you want to receive with.
          </span>
        )}
      </div>
      {error && (
        <Notice tone="bad" className="mt-6">
          {error.message}
        </Notice>
      )}
    </motion.div>
  );
}

/** Renders children only with an unlocked session (optionally requiring spending capability). */
export function IdentityGate({ children, requireSpend, title, description }: { children: (s: UnlockedSession) => ReactNode; requireSpend?: boolean; title?: string; description?: string }) {
  const { session } = useIdentity();
  if (session.status !== "unlocked") return <UnlockPanel title={title}>{description}</UnlockPanel>;
  if (requireSpend && session.mode !== "full") {
    return <UnlockPanel title="Spending keys required">This device is unlocked in watch-only mode. Sign with your wallet to unlock spending.</UnlockPanel>;
  }
  return <>{children(session)}</>;
}
