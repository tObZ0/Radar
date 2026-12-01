"use client";
import { useMemo, useState } from "react";
import { EyeOff, Lock, Send } from "lucide-react";
import { parseUnits } from "viem";
import { limitAmounts } from "@darkpool/sdk";
import { useBalances, useDeployment, useMatcher, useProtocolParams, TRUST_MODE } from "@/lib/hooks";
import { useOrders, type OrderParams } from "@/lib/orders";
import { fmtAmount } from "@/lib/format";
import { Badge, Button, Input, KV, Notice, Panel, PanelHeader, Segmented, cx } from "../ui";
import { ChainGate, UnlockGate } from "../gates";

const EXPIRIES = [
  { label: "15m", sec: 900 },
  { label: "1h", sec: 3600 },
  { label: "1d", sec: 86400 },
  { label: "7d", sec: 7 * 86400 },
];

export function OrderForm({ className, detailed }: { className?: string; detailed?: boolean }) {
  return (
    <Panel className={className}>
      <PanelHeader
        title={<span className="flex items-center gap-2"><Lock className="size-3.5 text-accent" /> Private order</span>}
        subtitle="Signed in your wallet, encrypted in this browser, visible only to the matcher."
      />
      <div className="p-4">
        <ChainGate compact>
          <UnlockGate compact>
            <Form detailed={detailed} />
          </UnlockGate>
        </ChainGate>
      </div>
    </Panel>
  );
}

function Form({ detailed }: { detailed?: boolean }) {
  const { tokens } = useDeployment();
  const b = useBalances();
  const matcher = useMatcher();
  const params = useProtocolParams();
  const { submit } = useOrders();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [size, setSize] = useState("");
  const [price, setPrice] = useState("");
  const [expiry, setExpiry] = useState(3600);
  const [advanced, setAdvanced] = useState(Boolean(detailed));
  const [minFillPct, setMinFillPct] = useState(0);
  const [slices, setSlices] = useState(1);
  const [maxPerBatchPct, setMaxPerBatchPct] = useState(0);
  const [interval, setIntervalSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "buy" | "sell"; text: string } | null>(null);

  const feeBps = params.data?.[0]?.status === "success" ? Number(params.data[0].result) : undefined;
  const paused = params.data?.[1]?.status === "success" ? Boolean(params.data[1].result) : false;
  const mode = matcher.data ? TRUST_MODE[matcher.data.mode] ?? "None" : undefined;
  const noMatcher = matcher.data && matcher.data.mode === 0;

  const calc = useMemo(() => {
    if (!tokens || !size || !price) return null;
    try {
      return limitAmounts({ side, size, limitPrice: price, baseDecimals: tokens.base.decimals, quoteDecimals: tokens.quote.decimals });
    } catch { return null; }
  }, [side, size, price, tokens]);

  if (!tokens) return null;
  const available = side === "sell" ? b.vaultBase : b.vaultQuote;
  const needed = calc?.sellAmount;
  const insufficient = needed !== undefined && available !== undefined && needed > available;
  let sizeErr: string | null = null;
  try { if (size) parseUnits(size, tokens.base.decimals); } catch { sizeErr = "Invalid size"; }

  const go = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const p: OrderParams = { side, size, limitPrice: price, expirySec: expiry, minFillPct, slices, maxPerBatchPct, minIntervalSec: interval };
      const created = await submit(p);
      setMsg({ tone: "buy", text: `${created.length} encrypted order${created.length > 1 ? "s" : ""} submitted. Watch status under My orders.` });
      setSize("");
    } catch (e) {
      setMsg({ tone: "sell", text: e instanceof Error ? (e as { shortMessage?: string }).shortMessage ?? e.message.split("\n")[0]! : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Segmented value={side} onChange={setSide} options={[{ value: "buy", label: `Buy ${tokens.base.symbol}`, tone: "buy" }, { value: "sell", label: `Sell ${tokens.base.symbol}`, tone: "sell" }]} />
      <Input name="size" label="Size" hint={<>Vault: <span className="num">{fmtAmount(available, side === "sell" ? 18 : 6, side === "sell" ? 4 : 2)}</span> {side === "sell" ? tokens.base.symbol : tokens.quote.symbol}</>}
        value={size} onChange={(e) => setSize(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" inputMode="decimal" suffix={tokens.base.symbol} error={sizeErr} />
      <Input name="price" label="Limit price" hint={side === "buy" ? "Max you pay" : "Min you receive"}
        value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" inputMode="decimal" suffix={`${tokens.quote.symbol} / ${tokens.base.symbol}`} />
      <div>
        <div className="mb-1.5 text-xs text-muted">Expires in</div>
        <div className="grid grid-cols-4 gap-1">
          {EXPIRIES.map((x) => (
            <button key={x.sec} type="button" onClick={() => setExpiry(x.sec)} className={cx("h-8 rounded-md border text-xs", expiry === x.sec ? "border-accent-line bg-accent-soft text-fg" : "border-line text-muted hover:text-fg")}>{x.label}</button>
          ))}
        </div>
      </div>

      <button type="button" onClick={() => setAdvanced(!advanced)} className="text-xs text-accent hover:text-accent-strong">
        {advanced ? "Hide" : "Show"} execution preferences
      </button>
      {advanced && (
        <div className="space-y-3 rounded-lg border border-line bg-bg/60 p-3">
          <Range label="Minimum fill" value={minFillPct} onChange={setMinFillPct} max={100} step={5} fmt={(v) => (v ? `${v}% of order` : "Any size")}
            help="Rejects partial fills smaller than this. Also makes probing your order with tiny fills more expensive." />
          <Range label="Conceal size: split into" value={slices} onChange={setSlices} min={1} max={8} step={1} fmt={(v) => (v === 1 ? "1 order" : `${v} independent orders`)}
            help="Each part gets its own random salt and hash, so fills cannot be linked to one parent. Settlements still show your address." />
          <Range label="Max per batch (TWAP)" value={maxPerBatchPct} onChange={setMaxPerBatchPct} max={100} step={5} fmt={(v) => (v ? `${v}% of each order` : "Unlimited")}
            help="Enforced on-chain: no single batch can fill more than this." />
          <Range label="Min time between fills" value={interval} onChange={setIntervalSec} max={3600} step={30} fmt={(v) => (v ? `${v}s` : "None")}
            help="Enforced on-chain. Combine with the batch cap to execute large orders gradually." />
        </div>
      )}

      {calc && (
        <div className="rounded-lg border border-line bg-bg/60 px-3 py-1.5">
          <KV k={side === "buy" ? "Max spend" : "Selling"} v={`${fmtAmount(calc.sellAmount, side === "buy" ? 6 : 18, side === "buy" ? 2 : 6)} ${side === "buy" ? tokens.quote.symbol : tokens.base.symbol}`} />
          <KV k={side === "buy" ? "Receive exactly" : "Receive at least"} v={`${fmtAmount(calc.minBuyAmount, side === "buy" ? 18 : 6, side === "buy" ? 6 : 2)} ${side === "buy" ? tokens.base.symbol : tokens.quote.symbol}`} />
          <KV k="Protocol fee" v={feeBps === undefined ? "—" : `${(feeBps / 100).toFixed(2)}% (counted inside your limit)`} />
          <KV k="Matcher" v={mode ? <Badge tone={mode === "Attested" ? "buy" : "warn"}>{mode}</Badge> : "—"} mono={false} />
        </div>
      )}

      {insufficient && <Notice tone="warn">Your vault balance is below this order&apos;s maximum. The matcher only fills up to your available vault balance. Deposit first.</Notice>}
      {noMatcher && <Notice tone="sell">No matcher is registered on-chain. Orders cannot be matched right now.</Notice>}
      {paused && <Notice tone="sell">Settlement is paused by the guardian. Withdrawals are unaffected.</Notice>}

      <Button className="w-full" size="lg" variant={side === "buy" ? "buy" : "sell"} disabled={!calc || Boolean(sizeErr) || busy || Boolean(noMatcher)} loading={busy} onClick={go}>
        <Send className="size-4" /> Sign &amp; submit privately
      </Button>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-faint">
        <EyeOff className="mt-0.5 size-3.5 shrink-0" />
        Unfilled orders are never published. Filled quantity, price and your address become public at settlement.
        {mode === "Operator-trusted" && " In operator-trusted mode the matcher operator can read orders."}
      </p>
    </div>
  );
}

function Range({ label, value, onChange, min = 0, max, step, fmt, help }: { label: string; value: number; onChange: (v: number) => void; min?: number; max: number; step: number; fmt: (v: number) => string; help: string }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-xs"><span className="text-muted">{label}</span><span className="num text-fg">{fmt(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
      <span className="mt-1 block text-[11px] leading-relaxed text-faint">{help}</span>
    </label>
  );
}
