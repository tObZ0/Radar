"use client";

import { motion } from "framer-motion";
import { ArrowDownToLine, Check, CircleAlert, FileInput, Loader2, Radar, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { http, isAddress, type Address, type Hex, type PublicClient } from "viem";
import { useConnection } from "wagmi";
import { computeStealthPrivateKey, decodeReceipt } from "@shade/stealth";
import { PageHeader } from "@/components/shell/page-header";
import { IdentityGate } from "@/components/identity/identity-gate";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Notice, Skeleton } from "@/components/ui/states";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ExplorerLink } from "@/components/explorer-link";
import { TokenAmount } from "@/components/token-amount";
import { useScanner } from "@/hooks/use-scan";
import type { StealthHolding } from "@/lib/scan/balances";
import { paymentFromReceipt } from "@/lib/scan/scanner";
import { sweepStealthAddress, SweepError, type SweepStep } from "@/lib/sweep/sweep";
import { newId, recordHistory, type SweptEntry } from "@/lib/history";
import type { UnlockedSession } from "@/lib/vault/session";
import { formatAmount, shortHex, timeAgo } from "@/lib/format";
import { cn } from "@/lib/cn";

const hasFunds = (h: StealthHolding) => h.sweepable;

function ScanBar({ s }: { s: ReturnType<typeof useScanner> }) {
  const { state, progress, scan, network, canScan, protocol } = s;
  const pct = progress && progress.to > progress.from ? Number(((progress.scannedTo - progress.from) * 1000n) / (progress.to - progress.from)) / 10 : 0;
  return (
    <Panel>
      <PanelBody className="flex flex-wrap items-center gap-5">
        <div className={cn("grid size-11 place-items-center rounded-2xl bg-charcoal text-silver shadow-[var(--shadow-panel)]", scan.isPending && "text-bone")}>
          <Radar className={cn("size-5", scan.isPending && "animate-[spin_2.4s_linear_infinite]")} strokeWidth={1.6} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm">
            {!protocol?.canAnnounce
              ? `Announcer unavailable on ${network.chain.name}`
              : scan.isPending
                ? `Scanning ${network.chain.name}…`
                : state
                  ? `Up to date with block ${state.cursor.toLocaleString("en-US")}`
                  : "Not scanned yet"}
          </div>
          <div className="mt-1 text-xs text-mist">
            {scan.isPending && progress
              ? `${progress.scannedTo.toLocaleString("en-US")} / ${progress.to.toLocaleString("en-US")} · view-tag filtering locally`
              : state
                ? `Last scan ${timeAgo(state.updatedAt)} · announcements are checked in this browser with your viewing key`
                : `Starting from block ${network.announcer?.startBlock.toLocaleString("en-US") ?? "—"}, when the announcer was deployed`}
          </div>
          {scan.isPending && (
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-steel">
              <motion.div className="h-full bg-bone" animate={{ width: `${Math.max(4, pct)}%` }} transition={{ ease: "easeOut" }} />
            </div>
          )}
          {scan.isError && <div className="mt-2 text-xs text-bad">{(scan.error as Error).message.split("\n")[0]}</div>}
        </div>
        <Button variant="secondary" size="sm" disabled={!canScan} loading={scan.isPending} onClick={() => scan.mutate()}>
          <RefreshCw className="size-3.5" /> Scan now
        </Button>
      </PanelBody>
    </Panel>
  );
}

function HoldingRow({ h, selected, onToggle, chainId, disabled }: { h: StealthHolding; selected: boolean; onToggle: () => void; chainId: number; disabled?: boolean }) {
  const latest = h.payments[0]!;
  const funds = hasFunds(h);
  return (
    <label className={cn("grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-4 border-t border-line px-6 py-4 transition first:border-t-0 hover:bg-white/[0.015]", !funds && "cursor-default opacity-60")}>
      <input type="checkbox" className="size-4 accent-[#ededee]" checked={selected} onChange={onToggle} disabled={!funds || disabled} aria-label={`Select ${h.stealthAddress}`} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {h.native > 0n && (
            <span className="font-display text-2xl tabular">
              {formatAmount(h.native, 18)} <span className="font-sans text-sm text-mist">HYPE</span>
            </span>
          )}
          {h.tokens
            .filter((t) => t.balance > 0n)
            .map((t) => (
              <span key={t.token} className="font-display text-2xl tabular">
                <TokenAmount chainId={chainId} token={t.token} amount={t.balance} />
              </span>
            ))}
          {!funds && <span className="text-sm text-mist">Collected{h.native > 0n ? ` · ${formatAmount(h.native, 18, 8)} HYPE dust` : ""}</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mist">
          <ExplorerLink address={h.stealthAddress} chainId={chainId} />
          <span>{latest.timestamp ? timeAgo(latest.timestamp) : latest.source === "receipt" ? "from receipt" : "—"}</span>
          {latest.sender && <span>from {shortHex(latest.sender)}</span>}
          {h.payments.length > 1 && <span>{h.payments.length} payments</span>}
          {latest.decoded.invoiceTag && <Badge>invoice</Badge>}
        </div>
      </div>
      {latest.source === "receipt" ? <Badge tone="warn">receipt</Badge> : <Badge tone={funds ? "ok" : "neutral"}>{funds ? "available" : "empty"}</Badge>}
    </label>
  );
}

function ReceiptDialog({ open, onClose, s, session, initial }: { open: boolean; onClose: () => void; s: ReturnType<typeof useScanner>; session: UnlockedSession; initial?: string }) {
  const [text, setText] = useState(initial ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (initial) setText(initial);
  }, [initial]);
  return (
    <Dialog open={open} onClose={onClose} title="Import a receipt" description="Use a receipt when a payment was sent without an announcement. It is verified against your viewing key locally.">
      <div className="grid gap-4">
        <Field label="Receipt" error={error}>
          {(p) => <Textarea {...p} value={text} onChange={(e) => setText(e.target.value)} placeholder="shade-receipt:99901:0x…:0x…" className="font-mono text-xs" spellCheck={false} />}
        </Field>
        <Button
          loading={busy}
          disabled={!text.trim()}
          onClick={async () => {
            setBusy(true);
            setError(undefined);
            try {
              const r = decodeReceipt(text);
              if (r.chainId !== s.network.chain.id) throw new Error(`This receipt is for chain ${r.chainId}; switch network first.`);
              await s.addPayment(await paymentFromReceipt(s.client!, r, session.viewing));
              toast({ title: "Payment found", description: shortHex(r.stealthAddress), tone: "ok" });
              onClose();
              if (window.location.hash) history.replaceState(null, "", window.location.pathname);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <FileInput className="size-4" /> Verify and add
        </Button>
      </div>
    </Dialog>
  );
}

type SweepState = { address: Address; status: "pending" | "running" | "done" | "error"; steps: SweepStep[]; error?: string };

function CollectDialog({ open, onClose, holdings, s, session }: { open: boolean; onClose: () => void; holdings: StealthHolding[]; s: ReturnType<typeof useScanner>; session: UnlockedSession }) {
  const { address: wallet } = useConnection();
  const [to, setTo] = useState("");
  const [ack, setAck] = useState(false);
  const [run, setRun] = useState<SweepState[] | null>(null);
  useEffect(() => {
    if (open) {
      setRun(null);
      setAck(false);
    }
  }, [open]);

  const valid = isAddress(to);
  const dest = valid ? (to as Address) : undefined;
  const linked = dest && [wallet, session.owner].some((a) => a && a.toLowerCase() === dest.toLowerCase());
  const ownStealth = dest && s.payments.some((p) => p.stealthAddress.toLowerCase() === dest.toLowerCase());
  const recent = holdings.some((h) => h.payments.some((p) => p.timestamp && Date.now() - p.timestamp < 30 * 60_000));
  const multi = holdings.length > 1;
  const warnings = [
    linked && { tone: "bad" as const, title: "This destination is linked to you", body: "Collecting into your connected or identity wallet publicly connects these payments to you. Use a fresh wallet that has never touched your public addresses." },
    multi && { tone: "warn" as const, title: `${holdings.length} payments to one destination`, body: "Sending several stealth addresses to the same wallet shows that they share an owner. Collect separately to different wallets if that matters." },
    recent && { tone: "warn" as const, title: "Very recent payment", body: "Collecting minutes after a payment makes it easier to match the two by timing. Waiting improves privacy." },
  ].filter(Boolean) as { tone: "bad" | "warn"; title: string; body: string }[];

  async function start() {
    if (!dest || !s.client || session.mode !== "full" || !session.spendingPrivateKey) return;
    const states: SweepState[] = holdings.map((h) => ({ address: h.stealthAddress, status: "pending", steps: [] }));
    setRun([...states]);
    const transport = http(s.network.chain.rpcUrls.default.http[0]);
    for (const [i, h] of holdings.entries()) {
      states[i] = { ...states[i]!, status: "running" };
      setRun([...states]);
      const payment = h.payments[0]!;
      try {
        const key = computeStealthPrivateKey({ ephemeralPublicKey: payment.ephemeralPublicKey, viewingPrivateKey: session.viewing.viewingPrivateKey, spendingPrivateKey: session.spendingPrivateKey });
        const res = await sweepStealthAddress({
          client: s.client as PublicClient,
          transport,
          chain: s.network.chain,
          stealthPrivateKey: key,
          to: dest,
          tokens: h.tokens.filter((t) => t.balance > 0n).map((t) => t.token),
          onStep: (step) => {
            states[i] = { ...states[i]!, steps: [...states[i]!.steps, step] };
            setRun([...states]);
          },
        });
        for (const step of res.steps) {
          const entry: SweptEntry = {
            kind: "swept",
            id: newId(),
            chainId: s.network.chain.id,
            createdAt: Date.now(),
            asset: step.kind === "native" ? { kind: "native" } : { kind: "erc20", token: step.token! },
            symbol: step.kind === "native" ? s.network.chain.nativeCurrency.symbol : "",
            decimals: step.kind === "native" ? 18 : 0,
            amount: step.amount,
            stealthAddress: h.stealthAddress,
            to: dest,
            txHash: step.hash as Hex,
            fee: step.fee ?? 0n,
          };
          await recordHistory(session.store, entry);
        }
        states[i] = { ...states[i]!, status: "done" };
      } catch (e) {
        states[i] = { ...states[i]!, status: "error", error: e instanceof SweepError ? e.message : (e as Error).message.split("\n")[0] };
      }
      setRun([...states]);
    }
    s.holdings.refetch();
  }

  const running = run?.some((r) => r.status === "running");
  const finished = run && !running && run.every((r) => r.status !== "pending");

  return (
    <Dialog open={open} onClose={running ? () => {} : onClose} dismissible={!running} title="Collect payments" description="Each one-time address signs its own transfer with a key derived in this tab. Your main wallet is not involved.">
      {!run ? (
        <div className="grid gap-4">
          <Field label="Destination wallet" error={to && !valid ? "Not a valid address" : ownStealth ? "That is one of your stealth addresses" : undefined} hint="Best practice: a brand-new wallet that has never interacted with your public addresses.">
            {(p) => <Input {...p} value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="0x…" className="font-mono text-[13px]" spellCheck={false} autoComplete="off" />}
          </Field>
          {warnings.map((w) => (
            <Notice key={w.title} tone={w.tone} title={w.title} icon={<TriangleAlert className="size-4" />}>
              {w.body}
            </Notice>
          ))}
          {warnings.length > 0 && valid && (
            <label className="flex items-start gap-3 text-sm text-silver">
              <input type="checkbox" className="mt-1 size-4 accent-[#ededee]" checked={ack} onChange={(e) => setAck(e.target.checked)} />I understand the privacy trade-off.
            </label>
          )}
          <div className="rounded-xl bg-ink p-4 text-xs leading-relaxed text-mist">
            Gas is paid from each address&apos;s own HYPE. Elysium refunds unused gas headroom to the stealth address, so a tiny amount of HYPE dust (≈0.000002) may remain.
          </div>
          <Button size="lg" disabled={!valid || !!ownStealth || (warnings.length > 0 && !ack) || session.mode !== "full"} onClick={start}>
            <ArrowDownToLine className="size-4" /> Collect {holdings.length} address{holdings.length > 1 ? "es" : ""}
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          {run.map((r) => (
            <div key={r.address} className="rounded-xl bg-ink px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-silver">{shortHex(r.address, 10, 6)}</span>
                {r.status === "running" ? <Loader2 className="size-4 animate-spin text-silver" /> : r.status === "done" ? <Check className="size-4 text-ok" /> : r.status === "error" ? <CircleAlert className="size-4 text-bad" /> : <span className="text-xs text-fog">queued</span>}
              </div>
              {r.steps.map((st) => (
                <div key={st.hash} className="mt-2 flex items-center justify-between text-xs text-mist">
                  <span>{st.kind === "native" ? `${formatAmount(st.amount, 18)} HYPE` : <TokenAmount chainId={s.network.chain.id} token={st.token!} amount={st.amount} />}</span>
                  <ExplorerLink tx={st.hash} chainId={s.network.chain.id} />
                </div>
              ))}
              {r.error && <div className="mt-2 text-xs text-bad">{r.error}</div>}
            </div>
          ))}
          {finished && (
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
          )}
        </div>
      )}
    </Dialog>
  );
}

function CollectView({ session }: { session: UnlockedSession }) {
  const s = useScanner(session);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collectOpen, setCollectOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptInitial, setReceiptInitial] = useState<string>();
  useEffect(() => {
    const m = window.location.hash.match(/receipt=([^&]+)/);
    if (m) {
      setReceiptInitial(decodeURIComponent(m[1]!));
      setReceiptOpen(true);
    }
  }, []);

  const holdings = useMemo(() => s.holdings.data ?? [], [s.holdings.data]);
  const available = holdings.filter(hasFunds);
  const emptied = holdings.filter((h) => !hasFunds(h));
  const chosen = available.filter((h) => selected.has(h.stealthAddress));
  const totalNative = available.reduce((a, h) => a + h.native, 0n);

  return (
    <div className="grid gap-5">
      <ScanBar s={s} />
      <Panel>
        <PanelHeader
          eyebrow="Available"
          title={available.length ? `${available.length} one-time address${available.length > 1 ? "es" : ""} holding funds` : "Nothing to collect"}
          description={available.length ? `${formatAmount(totalNative, 18)} HYPE plus any tokens listed below.` : undefined}
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setReceiptOpen(true)}>
                <FileInput className="size-3.5" /> Import receipt
              </Button>
              {available.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setSelected(selected.size === available.length ? new Set() : new Set(available.map((h) => h.stealthAddress)))}>
                  {selected.size === available.length ? "Clear" : "Select all"}
                </Button>
              )}
              <Button size="sm" disabled={chosen.length === 0 || session.mode !== "full"} onClick={() => setCollectOpen(true)}>
                <ArrowDownToLine className="size-3.5" /> Collect{chosen.length ? ` (${chosen.length})` : ""}
              </Button>
            </div>
          }
        />
        <div className="mt-6 border-t border-line">
          {s.holdings.isLoading ? (
            <div className="grid gap-3 p-6">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : available.length === 0 ? (
            <EmptyState icon={<Radar className="size-5" />} title={s.payments.length ? "All collected" : "No payments yet"}>
              {s.payments.length ? "Every payment you received has been collected." : "Share your pay link. Payments addressed to you appear here after a scan."}
            </EmptyState>
          ) : (
            available.map((h) => (
              <HoldingRow
                key={h.stealthAddress}
                h={h}
                chainId={s.network.chain.id}
                selected={selected.has(h.stealthAddress)}
                onToggle={() => setSelected((cur) => (cur.has(h.stealthAddress) ? new Set([...cur].filter((x) => x !== h.stealthAddress)) : new Set([...cur, h.stealthAddress])))}
              />
            ))
          )}
        </div>
        {session.mode !== "full" && available.length > 0 && <Notice tone="warn" className="m-6 mt-0">Watch-only session: you can see payments but collecting needs your wallet signature.</Notice>}
      </Panel>
      {emptied.length > 0 && (
        <Panel>
          <PanelHeader eyebrow="Collected" title={`${emptied.length} empty address${emptied.length > 1 ? "es" : ""}`} description="Already swept. Kept so you can audit them." />
          <div className="mt-6 border-t border-line">
            {emptied.map((h) => (
              <HoldingRow key={h.stealthAddress} h={h} chainId={s.network.chain.id} selected={false} onToggle={() => {}} disabled />
            ))}
          </div>
        </Panel>
      )}
      <CollectDialog
        open={collectOpen}
        onClose={() => {
          setCollectOpen(false);
          setSelected(new Set());
        }}
        holdings={chosen}
        s={s}
        session={session}
      />
      <ReceiptDialog open={receiptOpen} onClose={() => setReceiptOpen(false)} s={s} session={session} initial={receiptInitial} />
    </div>
  );
}

export default function CollectPage() {
  return (
    <>
      <PageHeader eyebrow="Payments" title="Collect" description="Find the payments addressed to you and move them to a wallet of your choice. Scanning uses only your viewing key, in this browser." />
      <IdentityGate title="Unlock to find your payments">{(session) => <CollectView session={session} />}</IdentityGate>
    </>
  );
}
