"use client";
import { useState } from "react";
import { Droplets } from "lucide-react";
import { useDeployment, useVaultTvl } from "@/lib/hooks";
import { useOrders } from "@/lib/orders";
import { fmtAmount } from "@/lib/format";
import { Button, Input, KV, Notice, Panel, PanelHeader, Stat } from "@/components/ui";
import { ChainGate, UnlockGate } from "@/components/gates";
import { BalancesPanel } from "@/components/trade/balances";
import { MyOrders } from "@/components/trade/my-orders";

export function PoolsView() {
  const { dep } = useDeployment();
  const tvl = useVaultTvl();
  const v = (i: number) => (tvl.data?.[i]?.status === "success" ? (tvl.data[i]!.result as bigint) : undefined);
  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader title="WHYPE / USDC pool" subtitle="Vault balances are public on-chain. Resting quotes are not." />
        <div className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
          <Stat label="Vault WHYPE" value={dep ? fmtAmount(v(0), 18, 2) : "—"} />
          <Stat label="Vault USDC" value={dep ? fmtAmount(v(1), 6, 0) : "—"} />
          <Stat label="Resting liquidity" value="Private" hint="Never aggregated or displayed" />
          <Stat label="Fee to LPs" value="Spread" hint="LPs earn their quoted spread" />
        </div>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Panel>
          <PanelHeader title={<span className="flex items-center gap-2"><Droplets className="size-3.5 text-accent" /> Provide hidden liquidity</span>} subtitle="Places two independent sealed orders: a bid below and an ask above your reference price." />
          <div className="p-4"><ChainGate compact><UnlockGate compact><LpForm /></UnlockGate></ChainGate></div>
        </Panel>
        <BalancesPanel />
      </div>
      <MyOrders title="Your resting quotes and orders" filter="open" />
    </div>
  );
}

function LpForm() {
  const { submit } = useOrders();
  const [mid, setMid] = useState("");
  const [spreadBps, setSpreadBps] = useState("50");
  const [size, setSize] = useState("");
  const [minFill, setMinFill] = useState(10);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "buy" | "sell"; text: string } | null>(null);
  const m = Number(mid), sp = Number(spreadBps) / 10_000;
  const bid = m > 0 ? (m * (1 - sp / 2)).toFixed(4) : "";
  const ask = m > 0 ? (m * (1 + sp / 2)).toFixed(4) : "";
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const common = { size, expirySec: days * 86400, minFillPct: minFill, slices: 1, maxPerBatchPct: 0, minIntervalSec: 0 };
      await submit({ ...common, side: "buy", limitPrice: bid });
      await submit({ ...common, side: "sell", limitPrice: ask });
      setMsg({ tone: "buy", text: `Two sealed quotes placed: bid ${bid}, ask ${ask}.` });
    } catch (e) {
      setMsg({ tone: "sell", text: e instanceof Error ? e.message.split("\n")[0]! : String(e) });
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input name="lp-mid" label="Reference price" value={mid} onChange={(e) => setMid(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" suffix="USDC" />
        <Input name="lp-spread" label="Total spread" value={spreadBps} onChange={(e) => setSpreadBps(e.target.value.replace(/[^0-9]/g, ""))} suffix="bps" />
        <Input name="lp-size" label="Size per side" value={size} onChange={(e) => setSize(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" suffix="WHYPE" />
        <Input name="lp-days" label="Lifetime" value={String(days)} onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value.replace(/[^0-9]/g, "")) || 1)))} suffix="days" />
      </div>
      <label className="block text-xs text-muted">Minimum fill: <span className="num text-fg">{minFill}%</span>
        <input type="range" min={0} max={100} step={5} value={minFill} onChange={(e) => setMinFill(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
      </label>
      <div className="rounded-lg border border-line bg-bg/60 px-3 py-1.5">
        <KV k="Bid (buy WHYPE)" v={bid || "—"} />
        <KV k="Ask (sell WHYPE)" v={ask || "—"} />
      </div>
      <Notice>Your bid and ask never cross each other, so the matcher's self-trade rule keeps both live. In each batch at most one side can fill. Keep both sides funded in the vault.</Notice>
      <Button className="w-full" variant="primary" loading={busy} disabled={!bid || !ask || !size} onClick={go}>Sign &amp; place both quotes</Button>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
