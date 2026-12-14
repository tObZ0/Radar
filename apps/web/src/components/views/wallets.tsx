"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { int, pct, sats } from "@/lib/format";
import { RuneLink, WalletLink } from "../entities";
import { Button, Card, Empty, ErrorState, Input, PageHeader, Rows, Table, Td, Th } from "../ui";
import { LabelChip, useWallet } from "./wallet";

// Mirrors RULES in packages/intel/src/classify.ts (the criteria text each label reports).
const RULES = [
  ["Whale", "≥1% of the circulating supply of a rune with ≥10 holders, or a top-10 holder of a rune with ≥50 holders."],
  ["Early Buyer", "Acquired within 144 blocks of etching, or among the first 50 receivers."],
  ["Accumulator", "≥3 inbound txs and position growth ≥50% over 30 days."],
  ["Distributor", "≥2 outbound txs and net outflow ≥25% of the position over 30 days."],
  ["Active Trader", "≥10 rune transactions in 7 days with both inflows and outflows."],
  ["Long-term Holder", "Holds a position with no outflows for ≥4,320 blocks (~30 days)."],
  ["New Market Participant", "First rune activity within the last 1,008 blocks, with ≥1,008 blocks of prior index coverage showing none."],
];

export function WalletsView() {
  const router = useRouter();
  const [addr, setAddr] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [cmp, setCmp] = useState<[string, string] | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader title="Wallet Intelligence" sub="Profiles, behavioral classification and comparisons built from indexed rune balance changes. Wallets are described by behaviour only; no identity is inferred." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Look up a wallet">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (addr.trim()) router.push(`/wallets/${addr.trim()}`); }}>
            <Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="bc1p… / bc1q… / 1… / 3…" aria-label="Bitcoin address" />
            <Button variant="primary">Open</Button>
          </form>
          <p className="mt-2 text-xs text-faint">Only a public address is needed. Rune Intelligence never asks for keys or seed phrases.</p>
        </Card>
        <Card title="Compare two wallets">
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (a.trim() && b.trim()) setCmp([a.trim(), b.trim()]); }}>
            <Input value={a} onChange={(e) => setA(e.target.value)} placeholder="First address" aria-label="First address" />
            <Input value={b} onChange={(e) => setB(e.target.value)} placeholder="Second address" aria-label="Second address" />
            <Button variant="primary">Compare</Button>
          </form>
        </Card>
      </div>
      {cmp && <Comparison a={cmp[0]} b={cmp[1]} />}
      <Card title="How labels are assigned" sub="Deterministic rules over indexed data. A label is only shown with the evidence that triggered it.">
        <dl className="grid gap-x-8 gap-y-2 text-xs md:grid-cols-2">
          {RULES.map(([k, v]) => <div key={k}><dt className="font-medium text-ink">{k}</dt><dd className="text-muted">{v}</dd></div>)}
        </dl>
      </Card>
    </div>
  );
}

function Comparison({ a, b }: { a: string; b: string }) {
  const qa = useWallet(a), qb = useWallet(b);
  if (qa.isError || qb.isError) return <Card><ErrorState error={qa.error ?? qb.error} /></Card>;
  if (!qa.data || !qb.data) return <Card><Rows n={6} /></Card>;
  const [x, y] = [qa.data, qb.data];
  const shared = x.positions.filter((p) => y.positions.some((q) => q.runeId === p.runeId));
  const metrics: [string, (w: typeof x) => string][] = [
    ["Runes held", (w) => int(w.summary.runesHeld)],
    ["Runes touched", (w) => int(w.summary.runesTouched)],
    ["Rune txs", (w) => int(w.summary.txCount)],
    ["Txs last ~7d", (w) => int(w.classification.metrics.txCount7d)],
    ["First seen block", (w) => int(w.summary.firstSeen)],
    ["Last active block", (w) => int(w.summary.lastSeen)],
    ["Portfolio value", (w) => (w.summary.portfolio ? sats(w.summary.portfolio.valueSats) : "unpriced")],
  ];
  return (
    <Card title="Comparison">
      <Table>
        <thead><tr><Th></Th><Th><WalletLink owner={x.address} /></Th><Th><WalletLink owner={y.address} /></Th></tr></thead>
        <tbody>
          <tr><Td className="text-faint">Labels</Td><Td><div className="flex flex-wrap gap-1">{x.classification.labels.map((l) => <LabelChip key={l.label} l={l} />)}</div></Td><Td><div className="flex flex-wrap gap-1">{y.classification.labels.map((l) => <LabelChip key={l.label} l={l} />)}</div></Td></tr>
          {metrics.map(([k, f]) => <tr key={k}><Td className="text-faint">{k}</Td><Td className="tnum">{f(x)}</Td><Td className="tnum">{f(y)}</Td></tr>)}
        </tbody>
      </Table>
      <h3 className="mt-5 mb-1 text-xs font-medium text-muted">Runes both hold ({shared.length})</h3>
      {shared.length === 0 ? <Empty title="No rune held by both wallets" /> : (
        <Table>
          <thead><tr><Th>Rune</Th><Th right>Share · first</Th><Th right>Share · second</Th><Th right>Entered (first / second)</Th></tr></thead>
          <tbody>
            {shared.map((p) => {
              const o = y.positions.find((q) => q.runeId === p.runeId)!;
              return (
                <tr key={p.runeId}>
                  <Td><RuneLink id={p.runeId} name={p.spacedName} symbol={p.symbol} /></Td>
                  <Td right>{pct(p.share)}</Td><Td right>{pct(o.share)}</Td>
                  <Td right className="text-xs text-muted">{int(p.firstHeight)} / {int(o.firstHeight)}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
