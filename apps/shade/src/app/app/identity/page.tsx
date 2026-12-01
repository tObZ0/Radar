"use client";

import { BookUser, CheckCircle2, Globe2 } from "lucide-react";
import Link from "next/link";
import { useConnection } from "wagmi";
import { PageHeader } from "@/components/shell/page-header";
import { IdentityGate } from "@/components/identity/identity-gate";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Badge, Notice, Skeleton } from "@/components/ui/states";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy";
import { ExplorerLink } from "@/components/explorer-link";
import { usePublishToRegistry, useRegistryEntry } from "@/hooks/use-registry";
import { useProtocolStatus } from "@/hooks/use-protocol-status";
import type { UnlockedSession } from "@/lib/vault/session";

function KeyRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="grid gap-1.5 border-t border-line py-4 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between">
        <span className="text-[13px] text-silver">{label}</span>
        <CopyButton value={value} compact label={`Copy ${label}`} />
      </div>
      <code className="break-all font-mono text-xs leading-relaxed text-mist">{value}</code>
      {hint && <span className="text-xs text-fog">{hint}</span>}
    </div>
  );
}

function RegistryPanel({ s }: { s: UnlockedSession }) {
  const { address } = useConnection();
  const owner = s.mode === "full" ? s.owner : address;
  const entry = useRegistryEntry(owner);
  const pub = usePublishToRegistry();
  const { data: status } = useProtocolStatus(pub.network);
  const matches = entry.data?.toLowerCase() === s.metaHex.toLowerCase();

  return (
    <Panel>
      <PanelHeader
        eyebrow="ERC-6538 registry"
        title="Make your wallet payable in private"
        description="Publishing links your public wallet address to your stealth meta-address on-chain. Anyone can then pay your plain 0x address privately — each payment still lands at a fresh, unlinkable address."
      />
      <PanelBody className="grid gap-4">
        {!status?.canUseRegistry ? (
          <Notice tone="warn">The registry is not available on {pub.network.chain.name}. Publishing is disabled.</Notice>
        ) : !owner ? (
          <Notice>Connect your wallet to check its registry entry.</Notice>
        ) : entry.isLoading ? (
          <Skeleton className="h-12" />
        ) : entry.error ? (
          <Notice tone="bad">Could not read the registry: {String(entry.error.message).split("\n")[0]}</Notice>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-ink px-4 py-3.5">
            <div className="min-w-0">
              <div className="font-mono text-xs text-mist">{owner}</div>
              <div className="mt-1 text-sm">
                {matches ? "Published — points to this identity" : entry.data ? "Published — points to a different identity" : "Not published"}
              </div>
            </div>
            {matches ? (
              <Badge tone="ok" dot>
                live
              </Badge>
            ) : (
              <Button size="sm" loading={pub.status === "signing" || pub.status === "confirming"} onClick={() => pub.publish(s.metaHex)} disabled={s.mode !== "full"}>
                <Globe2 className="size-3.5" /> {entry.data ? "Replace entry" : "Publish"}
              </Button>
            )}
          </div>
        )}
        {pub.status === "confirming" && <Notice>Waiting for confirmation…</Notice>}
        {pub.status === "done" && pub.hash && (
          <Notice tone="ok" icon={<CheckCircle2 className="size-4" />}>
            Published. <ExplorerLink tx={pub.hash} className="text-ok" />
          </Notice>
        )}
        {pub.status === "error" && <Notice tone="bad">{pub.error}</Notice>}
        {s.mode !== "full" && <Notice tone="warn">Watch-only sessions cannot publish.</Notice>}
      </PanelBody>
    </Panel>
  );
}

export default function IdentityPage() {
  return (
    <>
      <PageHeader eyebrow="Account" title="Identity" description="Your stealth identity is two public keys anyone can pay, and two private keys that never leave this tab." />
      <IdentityGate>
        {(s) => (
          <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <div className="grid content-start gap-5">
              <Panel raised className="overflow-hidden">
                <div aria-hidden className="absolute -top-20 -right-10 size-72 rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.07),transparent_70%)]" />
                <PanelBody className="relative">
                  <div className="flex items-center justify-between">
                    <div className="eyebrow">Identity fingerprint</div>
                    <Badge tone={s.mode === "full" ? "ok" : "warn"} dot>
                      {s.mode === "full" ? "full access" : "watch-only"}
                    </Badge>
                  </div>
                  <div className="mt-5 font-display text-5xl tracking-wide text-metal md:text-6xl">{s.fingerprint}</div>
                  <p className="mt-4 max-w-md text-sm text-mist">Compare this fingerprint with a payer when sharing your link over an untrusted channel.</p>
                  <div className="mt-8 rounded-xl bg-ink p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[13px] text-silver">Stealth meta-address</span>
                      <CopyButton value={s.uri} />
                    </div>
                    <code className="block break-all font-mono text-xs leading-relaxed text-mist">{s.uri}</code>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Link href="/app/receive">
                      <Button size="sm">Share pay link</Button>
                    </Link>
                    <Link href="/app/security">
                      <Button size="sm" variant="secondary">
                        Security & backups
                      </Button>
                    </Link>
                  </div>
                </PanelBody>
              </Panel>
              <RegistryPanel s={s} />
            </div>
            <Panel>
              <PanelHeader eyebrow="Public keys" title="What payers see" description="Safe to share. These keys let anyone derive a new address for you; they cannot spend or even find your payments." />
              <PanelBody>
                <KeyRow label="Spending public key" value={s.meta.spendingPublicKey} hint="Combined with each payment's secret to form the one-time address." />
                <KeyRow label="Viewing public key" value={s.meta.viewingPublicKey} hint="Used by payers to agree a secret only you can recompute." />
                {s.owner && <KeyRow label="Derived from wallet" value={s.owner} hint="Kept on this device only. Not published unless you use the registry." />}
                <div className="mt-2 flex items-start gap-3 rounded-xl bg-ink p-4 text-xs leading-relaxed text-mist">
                  <BookUser className="mt-0.5 size-4 shrink-0" />
                  Private keys are never displayed. Your viewing key can be exported for watch-only access from Security.
                </div>
              </PanelBody>
            </Panel>
          </div>
        )}
      </IdentityGate>
    </>
  );
}
