"use client";

import { ArrowDownLeft, ArrowRight, ArrowUpRight, Radar } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { UnlockPanel } from "@/components/identity/identity-gate";
import { Panel, PanelBody, PanelHeader, Stat } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/states";
import { ActivityRow } from "@/components/activity-row";
import { TokenAmount } from "@/components/token-amount";
import { LiveProtocol } from "@/components/landing/live-protocol";
import { useIdentity } from "@/hooks/use-identity";
import { useScanner } from "@/hooks/use-scan";
import { buildActivity, useHistoryEntries } from "@/hooks/use-activity";
import type { UnlockedSession } from "@/lib/vault/session";
import { formatAmount, timeAgo } from "@/lib/format";

const actions = [
  { href: "/app/receive", icon: ArrowDownLeft, title: "Receive", body: "Share your pay link" },
  { href: "/app/send", icon: ArrowUpRight, title: "Send", body: "Pay someone privately" },
  { href: "/app/collect", icon: Radar, title: "Collect", body: "Sweep what you received" },
];

function Dashboard({ session }: { session: UnlockedSession }) {
  const s = useScanner(session);
  const history = useHistoryEntries(session);
  const holdings = s.holdings.data ?? [];
  const native = holdings.filter((h) => h.sweepable).reduce((a, h) => a + h.native, 0n);
  const tokens = useMemo(() => {
    const m = new Map<string, bigint>();
    for (const h of holdings) for (const t of h.tokens) if (t.balance > 0n) m.set(t.token, (m.get(t.token) ?? 0n) + t.balance);
    return [...m.entries()];
  }, [holdings]);
  const activity = useMemo(() => buildActivity(history.data ?? [], s.payments, s.network.chain.id), [history.data, s.payments, s.network.chain.id]);
  const sent = (history.data ?? []).filter((h) => h.kind === "sent").length;

  return (
    <div className="grid gap-5">
      <Panel raised className="overflow-hidden">
        <div aria-hidden className="absolute -top-32 right-0 size-96 rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.06),transparent_70%)]" />
        <PanelBody className="relative grid gap-8 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="eyebrow">Ready to collect</div>
            <div className="mt-3 font-display text-6xl leading-none tabular">
              {formatAmount(native, 18, 4)} <span className="font-sans text-xl text-mist">HYPE</span>
            </div>
            {tokens.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-silver">
                {tokens.map(([t, b]) => (
                  <TokenAmount key={t} chainId={s.network.chain.id} token={t as `0x${string}`} amount={b} />
                ))}
              </div>
            )}
            <div className="mt-4 text-xs text-mist">
              {s.scan.isPending ? "Scanning…" : s.state ? `Scanned to block ${s.state.cursor.toLocaleString("en-US")} · ${timeAgo(s.state.updatedAt)}` : "Not scanned yet"}
            </div>
          </div>
          <Stat label="Payments received" value={s.payments.length} hint={`${holdings.filter((h) => h.sweepable).length} still holding funds`} />
          <Stat label="Payments sent" value={sent} hint={<span className="font-mono">{session.fingerprint}</span>} />
        </PanelBody>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-3">
        {actions.map((a) => (
          <Link key={a.href} href={a.href} className="surface group flex items-center gap-4 p-5 transition hover:-translate-y-0.5">
            <div className="grid size-10 place-items-center rounded-xl bg-charcoal text-silver shadow-[var(--shadow-panel)] transition group-hover:text-bone">
              <a.icon className="size-4" strokeWidth={1.7} />
            </div>
            <div className="flex-1">
              <div className="text-sm font-medium">{a.title}</div>
              <div className="text-xs text-mist">{a.body}</div>
            </div>
            <ArrowRight className="size-4 text-fog transition group-hover:translate-x-0.5 group-hover:text-silver" />
          </Link>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Panel>
          <PanelHeader eyebrow="Recent activity" title="Latest movements" action={<Link href="/app/history"><Button size="sm" variant="ghost">View all</Button></Link>} />
          <div className="mt-4 border-t border-line">
            {activity.length === 0 ? (
              <EmptyState title="Quiet so far">Share your pay link to receive your first private payment.</EmptyState>
            ) : (
              activity.slice(0, 6).map((i) => <ActivityRow key={`${i.kind}:${i.id}`} item={i} />)
            )}
          </div>
        </Panel>
        <div className="grid content-start gap-5">
          <LiveProtocol />
          <Panel>
            <PanelBody className="flex items-center justify-between gap-3">
              <div>
                <div className="eyebrow">Session</div>
                <div className="mt-2 text-sm">{session.mode === "full" ? "Full access" : "Watch-only"}</div>
              </div>
              <Badge tone={session.mode === "full" ? "ok" : "warn"} dot>
                {session.fingerprint}
              </Badge>
            </PanelBody>
          </Panel>
        </div>
      </div>
    </div>
  );
}

export default function Overview() {
  const { session } = useIdentity();
  return (
    <>
      <PageHeader eyebrow="Overview" title={session.status === "unlocked" ? "In the shade." : "Welcome to SHADE."} description="Private balances, recent payments and protocol health at a glance." />
      {session.status === "unlocked" ? (
        <Dashboard session={session} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <UnlockPanel />
          <LiveProtocol />
        </div>
      )}
    </>
  );
}
