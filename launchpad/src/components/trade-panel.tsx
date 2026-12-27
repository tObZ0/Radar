"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { erc20Abi, formatEther } from "viem";
import { usePublicClient } from "wagmi";
import { amount as fmt, parseAmount, price, toNum } from "@/lib/format";
import { BPS, curveBuy, curveSell, FAIR_SALE, fairBuy, fairSell, poolBuy, poolSell, TOKENS_PER_SHARE } from "@/lib/math";
import type { TokenDetail } from "@/lib/types";
import { useActions } from "./actions";
import { api, errorText, useAccountCtx, useConfig, useToast } from "./providers";
import { SafetyList } from "./safety";
import { Notice, Tabs } from "./ui";

export function useBalances(t: TokenDetail) {
  const cfg = useConfig();
  const { address } = useAccountCtx();
  const pub = usePublicClient({ chainId: cfg.chainId });
  const q = cfg.quotes.find((x) => x.symbol === t.quote);
  return useQuery({
    queryKey: ["balance", address, t.address, t.quote], enabled: !!address,
    queryFn: async () => {
      if (cfg.mode === "demo") {
        const p = await api<{ balances: Record<string, string>; holdings: { token: { address: string }; balance: string }[] }>(`/api/portfolio?account=${address}`);
        return { quote: p.balances[t.quote] ?? "0", token: p.holdings.find((h) => h.token.address === t.address)?.balance ?? "0" };
      }
      const erc = (a: `0x${string}`) => pub!.readContract({ address: a, abi: erc20Abi, functionName: "balanceOf", args: [address!] });
      const [quote, token] = await Promise.all([!q ? 0n : q.native ? pub!.getBalance({ address: address! }) : erc(q.address), erc(t.address)]);
      return { quote: quote.toString(), token: token.toString() };
    },
  });
}

export function TradePanel({ t }: { t: TokenDetail }) {
  const cfg = useConfig();
  const acct = useAccountCtx();
  const toast = useToast();
  const { trade, faucet } = useActions();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [text, setText] = useState("");
  const [slip, setSlip] = useState("1");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bal = useBalances(t);
  const quoteInfo = cfg.quotes.find((q) => q.symbol === t.quote);
  const byShare = t.kind === "fair" && !t.graduated;
  const buy = side === "buy";
  const unit = byShare ? "shares" : buy ? t.quote : t.symbol;

  const s = useMemo(() => ({ kind: t.kind, target: BigInt(t.state.target), raised: BigInt(t.state.raised), sold: BigInt(t.state.sold) }), [t]);
  const left = byShare ? (FAIR_SALE - s.sold) / TOKENS_PER_SHARE : 0n;
  const heldShares = BigInt(bal.data?.token ?? 0) / TOKENS_PER_SHARE;
  const est = useMemo(() => {
    const v = byShare ? (/^\d{1,4}$/.test(text.trim()) ? BigInt(text.trim()) : null) : parseAmount(text);
    if (!v) return null;
    if (t.graduated) {
      const [pq, pt] = [BigInt(t.state.poolQuote), BigInt(t.state.poolToken)];
      const r = buy ? poolBuy(pq, pt, v, t.buyTaxBps) : poolSell(pq, pt, v, t.sellTaxBps);
      const quote = buy ? v : (r as ReturnType<typeof poolSell>).quoteAmount;
      return { amount: v, quote, tokens: buy ? (r as ReturnType<typeof poolBuy>).tokenAmount : v, fee: 0n, refund: 0n, out: buy ? (r as ReturnType<typeof poolBuy>).tokenAmount : quote };
    }
    const r = byShare ? (buy ? fairBuy(s, v) : fairSell(s, v)) : buy ? curveBuy(s, v) : curveSell(s, v);
    return { amount: v, quote: r.quoteAmount, tokens: r.tokenAmount, fee: r.fee, refund: r.refund, out: buy ? r.tokenAmount : r.quoteAmount };
  }, [text, byShare, buy, t, s]);

  const slipBps = (() => { const n = Number(slip); return Number.isFinite(n) && n >= 0.1 && n <= 50 ? BigInt(Math.round(n * 100)) : null; })();
  const quoteBal = BigInt(bal.data?.quote ?? 0), tokenBal = BigInt(bal.data?.token ?? 0);
  const problem = !text.trim() ? null : !est || est.amount === 0n ? (byShare ? "Enter a whole number of shares." : "Enter an amount above zero.")
    : byShare && buy && est.amount > left ? `Only ${left} shares are left.`
    : byShare && buy && t.state.maxShares > 0 && heldShares + est.amount > BigInt(t.state.maxShares) ? `This launch allows ${t.state.maxShares} shares per wallet${heldShares > 0n ? `, and you hold ${heldShares}` : ""}.`
    : est.out === 0n ? "That amount is too small to trade."
    : acct.address && bal.data && (buy ? est.quote > quoteBal : est.tokens > tokenBal) ? `You do not have enough ${buy ? t.quote : t.symbol}.`
    : slipBps === null ? "Set slippage between 0.1% and 50%." : null;

  const reset = () => { setReview(false); setError(null); };
  const submit = async () => {
    if (!est || slipBps === null) return;
    setBusy(true); setError(null);
    try {
      const minOut = byShare && buy ? 0n : (est.out * (BPS - slipBps)) / BPS;
      await trade({ token: t, side, amount: est.amount, maxQuote: est.quote, minOut });
      toast(buy ? `Bought ${fmt(toNum(est.tokens))} ${t.symbol}.` : `Sold ${fmt(toNum(est.tokens))} ${t.symbol}.`, "good");
      setText(""); setReview(false);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const presets: [string, string][] = byShare ? (buy ? ["1", "5", "10", "25"].map((x) => [x, x]) : [["25%", (heldShares / 4n).toString()], ["50%", (heldShares / 2n).toString()], ["All", heldShares.toString()]])
    : buy ? [0.01, 0.05, 0.1, 0.25].map((f) => { const v = String(Number((toNum(t.state.target) * f).toPrecision(2))); return [v, v]; })
    : [["25%", formatEther(tokenBal / 4n)], ["50%", formatEther(tokenBal / 2n)], ["All", formatEther(tokenBal)]];

  return (
    <section className="card p-4" aria-label="Trade" data-testid="trade-panel">
      <div className="grid grid-cols-2 border-b border-line mb-4" role="group" aria-label="Side">
        {(["buy", "sell"] as const).map((k) => <button key={k} aria-pressed={side === k} onClick={() => { setSide(k); setText(""); reset(); }} className={`min-h-9 -mb-px border-b ${side === k ? (k === "buy" ? "border-leaf text-leaf" : "border-rust text-rust") : "border-transparent text-soft hover:text-ink"}`}>{k === "buy" ? "Buy" : "Sell"}</button>)}
      </div>
      <label className="block">
        <span className="flex justify-between text-[13px] mb-1"><span className="font-medium">{byShare ? `Shares to ${side}` : `Amount in ${unit}`}</span>
          {acct.address && bal.data && <span className="text-soft">You have {byShare && !buy ? `${heldShares} shares` : `${fmt(toNum(buy ? quoteBal : tokenBal))} ${buy ? t.quote : t.symbol}`}</span>}</span>
        <input className="field text-[15px]" inputMode={byShare ? "numeric" : "decimal"} value={text} placeholder="0" aria-invalid={!!problem} aria-describedby="trade-problem" onChange={(e) => { setText(e.target.value); reset(); }} data-testid="trade-amount" />
      </label>
      <div className="flex gap-1.5 mt-2">{presets.map(([label, v]) => <button key={label} className="btn btn-quiet btn-small flex-1 !px-1" disabled={v === "0"} onClick={() => { setText(v); reset(); }}>{label}</button>)}</div>
      <p id="trade-problem" className="text-rust text-[13px] mt-2 empty:hidden">{problem}</p>
      {est && !problem && (
        <dl className="mt-4 text-[13px] grid gap-1.5" data-testid="estimate">
          <Row k={buy ? "You pay" : "You sell"} v={buy ? `${fmt(toNum(est.quote))} ${t.quote}` : `${fmt(toNum(est.tokens))} ${t.symbol}`} />
          <Row k="You receive about" v={buy ? `${fmt(toNum(est.tokens))} ${t.symbol}` : `${fmt(toNum(est.quote))} ${t.quote}`} strong />
          {est.tokens > 0n && <Row k="Average price" v={`${price(toNum(est.quote) / toNum(est.tokens))} ${t.quote}`} />}
          {t.graduated ? <><Row k="Token tax" v={`${(buy ? t.buyTaxBps : t.sellTaxBps) / 100}%`} /><Row k="Pool fee" v="0.3%" /></> : <Row k="Fee (1%)" v={`${fmt(toNum(est.fee))} ${t.quote}`} />}
          {est.refund > 0n && <Row k="Not needed, stays with you" v={`${fmt(toNum(est.refund))} ${t.quote}`} />}
        </dl>
      )}
      {!byShare && <div className="flex items-center gap-1.5 mt-4 text-[13px]"><span className="text-soft mr-auto">Slippage limit (%)</span>{["1", "3", "5"].map((v) => <button key={v} aria-label={`${v}% slippage`} aria-pressed={slip === v} className={`min-h-7 pointer-coarse:min-h-11 px-2 rounded-[4px] border ${slip === v ? "border-accent bg-accent-tint text-accent" : "border-line hover:border-soft"}`} onClick={() => { setSlip(v); reset(); }}>{v}</button>)}<input aria-label="Slippage limit (%)" className="field !w-16 !min-h-7 !py-1 text-right" inputMode="decimal" value={slip} onChange={(e) => { setSlip(e.target.value); reset(); }} /></div>}

      {review && buy && <div className="mt-4 border-t border-line pt-3"><h3 className="text-[14px] mb-1">Check before you buy</h3><SafetyList items={t.safety} /></div>}
      {error && <div className="mt-3"><Notice tone="bad">{error}</Notice></div>}
      <div className="mt-4 grid gap-2">
        {!acct.address ? <button className="btn btn-primary w-full" onClick={() => acct.setConnectOpen(true)}>Connect wallet to trade</button>
          : cfg.mode === "chain" && acct.wrongNetwork ? <p className="text-amber text-[13px]">Switch to {cfg.chainName} to trade.</p>
          : buy && !review ? <button className="btn btn-primary w-full" disabled={!est || !!problem} onClick={() => setReview(true)}>Review buy</button>
          : <button className="btn btn-primary w-full" disabled={!est || !!problem || busy} onClick={submit}>{busy ? (acct.kind === "wallet" ? "Check your wallet" : "Working") : buy ? "Confirm buy" : "Sell"}</button>}
        {cfg.mode === "chain" && quoteInfo?.mock && !quoteInfo.native && acct.address && <button className="btn btn-quiet w-full" onClick={async () => { try { await faucet(quoteInfo.address); toast(`Added 100 test ${t.quote}.`, "good"); } catch (e) { toast(errorText(e), "bad"); } }}>Get test {t.quote}</button>}
      </div>
    </section>
  );
}
const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => <div className="flex justify-between gap-4"><dt className="text-soft">{k}</dt><dd className={`text-right break-all ${strong ? "font-medium" : ""}`}>{v}</dd></div>;
