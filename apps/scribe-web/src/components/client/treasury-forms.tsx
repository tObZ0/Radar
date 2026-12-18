"use client";
import { useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "../button";
import { useSubmit, FormMessage, Field } from "./forms";

const ACTIONS = [
  { v: "BTC_TRANSFER", l: "BTC transfer", exec: true },
  { v: "HOLDER_REWARD", l: "Holder reward", exec: true },
  { v: "RUNE_BURN", l: "Rune burn", exec: true },
  { v: "BUYBACK", l: "Buyback", exec: false },
  { v: "ORDINAL_PURCHASE", l: "Ordinal purchase", exec: false },
  { v: "HASHRATE_RENTAL", l: "Hashrate rental", exec: false },
] as const;

export function EmergencyPause({ paused }: { paused: boolean }) {
  const { busy, msg, submit } = useSubmit();
  return (
    <div className="flex items-center gap-3">
      <Button
        variant={paused ? "primary" : "danger"}
        disabled={busy}
        onClick={() => {
          const reason = paused ? "" : prompt("Reason for the emergency pause (recorded in the audit log):") ?? null;
          if (reason === null) return;
          submit("/api/treasury/pause", "POST", { paused: !paused, reason: reason || undefined }, paused ? "Treasury resumed" : "Treasury paused");
        }}
      >
        {paused ? <ShieldCheck /> : <ShieldAlert />} {paused ? "Lift emergency pause" : "Emergency pause"}
      </Button>
      <FormMessage msg={msg} />
    </div>
  );
}

export function AddWallet({ signerAddress }: { signerAddress: string | null }) {
  const [f, setF] = useState({ label: "", address: "", role: "TREASURY", signerManaged: false });
  const { busy, msg, submit } = useSubmit();
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_2fr_auto_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await submit("/api/treasury/wallets", "POST", f, "Wallet added; first sync queued")) setF({ label: "", address: "", role: "TREASURY", signerManaged: false }); }}>
      <Field label="Label"><input required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} className="field h-9 text-sm" /></Field>
      <Field label="Address"><input required value={f.address} onChange={(e) => setF({ ...f, address: e.target.value.trim() })} className="field h-9 font-mono text-[12.5px]" placeholder="bc1…" /></Field>
      <Field label="Role">
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} className="field h-9 text-sm">
          <option value="TREASURY">Treasury</option>
          <option value="RESERVE">Reserve</option>
          <option value="OPERATIONS">Operations</option>
        </select>
      </Field>
      <Button disabled={busy}>Add wallet</Button>
      <label className="flex items-center gap-2 text-xs text-stone sm:col-span-4">
        <input type="checkbox" checked={f.signerManaged} onChange={(e) => setF({ ...f, signerManaged: e.target.checked, address: e.target.checked && signerAddress ? signerAddress : f.address })} disabled={!signerAddress} />
        {signerAddress ? <>This is the signing service&apos;s wallet ({signerAddress.slice(0, 12)}…). Only this wallet can fund executed actions.</> : "No signing service with a key is reachable, so only watch-only wallets can be added."}
      </label>
      <div className="sm:col-span-4"><FormMessage msg={msg} /></div>
    </form>
  );
}

type Policy = { maxPerTxSats: string; dailyLimitSats: string; monthlyLimitSats: string; minReserveSats: string; approvalThresholdSats: string; requiredApprovals: number; allowedActions: string[]; alwaysApprove: string[]; maxFeeRate: number; destinationAllowlist: string[] };

export function PolicyForm({ p }: { p: Policy }) {
  const btc = (s: string) => String(Number(s) / 1e8);
  const [f, setF] = useState({ maxPerTx: btc(p.maxPerTxSats), daily: btc(p.dailyLimitSats), monthly: btc(p.monthlyLimitSats), reserve: btc(p.minReserveSats), threshold: btc(p.approvalThresholdSats), requiredApprovals: p.requiredApprovals, maxFeeRate: p.maxFeeRate, allowed: p.allowedActions, always: p.alwaysApprove, allowlist: p.destinationAllowlist.join("\n") });
  const { busy, msg, submit } = useSubmit();
  const sats = (v: string) => Math.round(Number(v) * 1e8);
  const toggle = (k: "allowed" | "always", v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const btcInput = (k: "maxPerTx" | "daily" | "monthly" | "reserve" | "threshold") => <input type="number" step="0.00000001" min={0} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="field h-9 text-sm tnum" />;
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit("/api/treasury/policy", "PATCH", { maxPerTxSats: sats(f.maxPerTx), dailyLimitSats: sats(f.daily), monthlyLimitSats: sats(f.monthly), minReserveSats: sats(f.reserve), approvalThresholdSats: sats(f.threshold), requiredApprovals: f.requiredApprovals, maxFeeRate: f.maxFeeRate, allowedActions: f.allowed, alwaysApprove: f.always, destinationAllowlist: f.allowlist.split(/\s+/).filter(Boolean) }, "Policy updated");
      }}
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field label="Max per transaction (BTC)">{btcInput("maxPerTx")}</Field>
        <Field label="Daily limit (BTC)">{btcInput("daily")}</Field>
        <Field label="Monthly limit (BTC)">{btcInput("monthly")}</Field>
        <Field label="Minimum reserve (BTC)">{btcInput("reserve")}</Field>
        <Field label="Approval at or above (BTC)">{btcInput("threshold")}</Field>
        <Field label="Approvals required"><input type="number" min={1} max={10} value={f.requiredApprovals} onChange={(e) => setF({ ...f, requiredApprovals: Number(e.target.value) })} className="field h-9 text-sm tnum" /></Field>
        <Field label="Max fee rate (sat/vB)"><input type="number" min={1} value={f.maxFeeRate} onChange={(e) => setF({ ...f, maxFeeRate: Number(e.target.value) })} className="field h-9 text-sm tnum" /></Field>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <fieldset>
          <legend className="mb-2 text-[13px] text-ink-2">Permitted actions</legend>
          {ACTIONS.map((a) => (
            <label key={a.v} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" checked={f.allowed.includes(a.v)} onChange={() => toggle("allowed", a.v)} /> {a.l}
              {!a.exec && <span className="text-xs text-stone">(no execution integration)</span>}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-[13px] text-ink-2">Always require approval</legend>
          {ACTIONS.map((a) => (
            <label key={a.v} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="checkbox" checked={f.always.includes(a.v)} onChange={() => toggle("always", a.v)} /> {a.l}
            </label>
          ))}
        </fieldset>
      </div>
      <Field label="Destination allowlist" hint="One address per line. Empty allows any valid address.">
        <textarea rows={3} value={f.allowlist} onChange={(e) => setF({ ...f, allowlist: e.target.value })} className="field py-2 font-mono text-[12px]" />
      </Field>
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={busy}>Save policy</Button>
        <FormMessage msg={msg} />
      </div>
    </form>
  );
}

export function ProposalForm({ suggestedFee }: { suggestedFee: number | null }) {
  const [f, setF] = useState({ action: "BTC_TRANSFER", amount: "", destination: "", feeRate: String(suggestedFee ?? 10), rationale: "", runeId: "", runeAmount: "", utxo: "" });
  const { busy, msg, submit } = useSubmit();
  const burn = f.action === "RUNE_BURN";
  const exec = ACTIONS.find((a) => a.v === f.action)?.exec;
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await submit(
          "/api/treasury/proposals",
          "POST",
          { action: f.action, amountSats: burn ? 0 : Math.round(Number(f.amount) * 1e8), destination: burn ? null : f.destination || null, feeRate: Number(f.feeRate), rationale: f.rationale, params: burn ? { runeId: f.runeId, amount: f.runeAmount, utxo: f.utxo } : {} },
          "Proposal recorded",
        );
        if (ok) setF({ ...f, amount: "", destination: "", rationale: "", runeId: "", runeAmount: "", utxo: "" });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Action">
          <select value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} className="field h-9 text-sm">
            {ACTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}{a.exec ? "" : " (record only)"}</option>)}
          </select>
        </Field>
        {!burn && <Field label="Amount (BTC)"><input required type="number" step="0.00000001" min="0.00000546" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="field h-9 text-sm tnum" /></Field>}
        <Field label="Fee rate (sat/vB)" hint={suggestedFee ? `Network now: ${suggestedFee}` : undefined}><input required type="number" min={1} value={f.feeRate} onChange={(e) => setF({ ...f, feeRate: e.target.value })} className="field h-9 text-sm tnum" /></Field>
      </div>
      {burn ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Rune id"><input required pattern="\d+:\d+" value={f.runeId} onChange={(e) => setF({ ...f, runeId: e.target.value.trim() })} placeholder="840000:3" className="field h-9 font-mono text-[12.5px]" /></Field>
          <Field label="Amount to burn (base units)"><input required pattern="\d+" value={f.runeAmount} onChange={(e) => setF({ ...f, runeAmount: e.target.value.trim() })} className="field h-9 font-mono text-[12.5px]" /></Field>
          <Field label="Treasury UTXO holding the runes"><input required pattern="[0-9a-f]{64}:\d+" value={f.utxo} onChange={(e) => setF({ ...f, utxo: e.target.value.trim() })} placeholder="txid:vout" className="field h-9 font-mono text-[12.5px]" /></Field>
        </div>
      ) : (
        <Field label="Destination address"><input required value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value.trim() })} className="field h-9 font-mono text-[12.5px]" placeholder="bc1…" /></Field>
      )}
      <Field label="Rationale" hint="Recorded publicly with the proposal."><textarea required minLength={10} rows={2} value={f.rationale} onChange={(e) => setF({ ...f, rationale: e.target.value })} className="field py-2 text-sm" /></Field>
      {!exec && <p className="text-xs text-amber">There is no execution integration for this action. It can be proposed, approved and recorded, but Scribe cannot carry it out.</p>}
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={busy}>Propose</Button>
        <FormMessage msg={msg} />
      </div>
    </form>
  );
}

export function AddRevenueSource() {
  const [f, setF] = useState({ name: "", kind: "", address: "", notes: "" });
  const { busy, msg, submit } = useSubmit();
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await submit("/api/treasury/revenue", "POST", { name: f.name, kind: f.kind, address: f.address || undefined, notes: f.notes || undefined }, "Recorded as not integrated")) setF({ name: "", kind: "", address: "", notes: "" }); }}>
      <Field label="Name"><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="field h-9 text-sm" /></Field>
      <Field label="Kind"><input required value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} placeholder="protocol fee…" className="field h-9 text-sm" /></Field>
      <Field label="Receiving address (optional)"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value.trim() })} className="field h-9 font-mono text-[12.5px]" /></Field>
      <Button disabled={busy}>Add</Button>
      <div className="sm:col-span-4"><FormMessage msg={msg} /></div>
    </form>
  );
}
