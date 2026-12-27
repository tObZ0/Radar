"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { KIND_LABEL } from "@/lib/brand";
import { ago, amount, pct, price, short } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";
import { Mark } from "./mark";
import { useConfig } from "./providers";

/** Curve or sale progress as a thin line. */
export function Progress({ bps, label = "Sold" }: { bps: number; label?: string }) {
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bps / 100)} className="block h-1 w-full rounded-full bg-edge/60 overflow-hidden"><div className="h-full rounded-full bg-accent" style={{ width: `${bps / 100}%` }} /></div>;
}

/** Project image, or a pattern drawn from its ticker. */
export function TokenImage({ token, size = 28 }: { token: { symbol: string; image: string | null }; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (token.image) return <img src={`/api/images/${token.image}`} alt="" width={size} height={size} className="shrink-0 rounded-[9px] object-cover bg-sunken" style={{ width: size, height: size }} />;
  return <span aria-hidden className="shrink-0 rounded-[9px] overflow-hidden" style={{ width: size, height: size }}><Mark seed={token.symbol} className="size-full block" /></span>;
}

export function KindTag({ kind }: { kind: TokenSummary["kind"] }) { return <span className="text-soft text-[13px] whitespace-nowrap">{KIND_LABEL[kind]}</span>; }

const COLS = "lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.7fr)_64px]";
const tax = (t: TokenSummary) => (t.kind === "taxed" ? `${t.buyTaxBps / 100}% buy, ${t.sellTaxBps / 100}% sell` : "None");
export function TokenRow({ t }: { t: TokenSummary }) {
  const sold = <span className={t.graduated ? "text-accent" : ""}>{t.graduated ? "Graduated" : pct(t.progressBps)}</span>;
  return (
    <Link href={`/token/${t.address}`} className="block border-t border-line hover:bg-sunken/60 text-[13px]" data-testid="token-card">
      <div className={`hidden lg:grid ${COLS} gap-x-5 items-center h-11`}>
        <span className="flex items-center gap-2.5 min-w-0"><TokenImage token={t} size={24} /><span className="font-medium truncate">{t.name}</span><span className="text-soft">{t.symbol}</span></span>
        <span className="text-soft">{KIND_LABEL[t.kind]}</span>
        <span className="text-right truncate">{amount(t.marketCap)} {t.quote}</span>
        <span className="text-right truncate">{amount(t.volume24h)} {t.quote}</span>
        <span className="text-right text-soft truncate">{tax(t)}</span>
        <span className="flex items-center gap-3 pl-6"><Progress bps={t.progressBps} /><span className="w-16 shrink-0">{sold}</span></span>
        <span className="text-right text-soft whitespace-nowrap">{ago(t.createdAt)}</span>
      </div>
      <div className="lg:hidden py-3 flex gap-3">
        <TokenImage token={t} size={32} />
        <div className="min-w-0 flex-1">
          <div className="flex justify-between gap-3"><span className="truncate"><span className="font-medium">{t.name}</span> <span className="text-soft">{t.symbol}</span></span>{sold}</div>
          <div className="my-2"><Progress bps={t.progressBps} /></div>
          <div className="flex flex-wrap justify-between gap-x-3 text-soft text-[12px]"><span>Market cap {amount(t.marketCap)} {t.quote}</span><span>24h volume {amount(t.volume24h)} {t.quote}</span></div>
          <div className="text-soft text-[12px]">{KIND_LABEL[t.kind]}{t.kind === "taxed" && `, pool tax ${tax(t)}`}</div>
        </div>
      </div>
    </Link>
  );
}
export function TokenList({ items }: { items: TokenSummary[] }) {
  return <div className="border-b border-line"><div aria-hidden className={`hidden lg:grid ${COLS} gap-x-5 text-soft text-[12px] pb-2`}><span>Project</span><span>Type</span><span className="text-right">Market cap</span><span className="text-right">24h volume</span><span className="text-right">Pool tax</span><span className="pl-6">Sold</span><span className="text-right">Launched</span></div>{items.map((t) => <TokenRow key={t.address} t={t} />)}</div>;
}

export function TokenCard({ t }: { t: TokenSummary }) {
  return (
    <Link href={`/token/${t.address}`} className="group flex flex-col rounded-[18px] overflow-hidden bg-surface hover:bg-sunken transition-colors" data-testid="token-card">
      <span aria-hidden className="block h-[132px] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {t.image ? <img src={`/api/images/${t.image}`} alt="" className="size-full object-cover" /> : <Mark seed={t.symbol} cols={6} rows={3} className="size-full block transition-transform duration-500 group-hover:scale-105" />}
      </span>
      <span className="p-4 flex flex-col grow">
        <span className="flex justify-between items-baseline gap-3"><span className="font-medium text-[17px] truncate">{t.name}</span><span className="text-soft text-[13px]">{t.symbol}</span></span>
        <span className="text-soft text-[13px]">{KIND_LABEL[t.kind]}{t.kind === "taxed" && `, pool tax ${tax(t)}`}</span>
        <span className="flex justify-between gap-3 mt-4 mb-4 text-[14px]"><span className="min-w-0"><span className="block text-soft text-[12px]">Market cap</span>{amount(t.marketCap)} {t.quote}</span><span className="min-w-0 text-right"><span className="block text-soft text-[12px]">24h volume</span>{amount(t.volume24h)} {t.quote}</span></span>
        <span className="mt-auto"><Progress bps={t.progressBps} /><span className="flex justify-between mt-2 text-[13px]"><span className={t.graduated ? "text-accent" : ""}>{t.graduated ? "Graduated" : `${pct(t.progressBps)} sold`}</span><span className="text-soft">{ago(t.createdAt)}</span></span></span>
      </span>
    </Link>
  );
}
export function TokenGrid({ items }: { items: TokenSummary[] }) { return <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,265px),1fr))] gap-4">{items.map((t) => <TokenCard key={t.address} t={t} />)}</div>; }

export function Notice({ tone = "info", children, action }: { tone?: "info" | "bad" | "warn"; children: React.ReactNode; action?: React.ReactNode }) {
  const c = { info: "bg-sunken", bad: "bg-rust-tint text-rust", warn: "bg-amber-tint text-amber" }[tone];
  return <div role={tone === "bad" ? "alert" : undefined} className={`rounded-[9px] px-4 py-3 text-[13px] flex flex-wrap items-center gap-3 justify-between ${c}`}><div className="min-w-0 break-words">{children}</div>{action}</div>;
}
export function Loading({ rows = 3 }: { rows?: number }) { return <div role="status" aria-label="Loading" className="grid gap-3">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-16 rounded-[9px] bg-sunken animate-pulse" />)}</div>; }
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) { return <div className="rounded-[9px] border border-dashed border-[#4c469f] px-4 py-8 text-center"><p className="font-medium">{title}</p>{children && <div className="text-soft mt-1 text-[13px] max-w-md mx-auto">{children}</div>}</div>; }
export function QueryState({ q, rows, children }: { q: { isPending: boolean; error: Error | null; refetch: () => unknown }; rows?: number; children: React.ReactNode }) {
  if (q.isPending) return <Loading rows={rows} />;
  if (q.error) return <Notice tone="bad" action={<button className="btn btn-quiet btn-small text-ink" onClick={() => q.refetch()}>Try again</button>}>{q.error.message}</Notice>;
  return <>{children}</>;
}
export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) { return <div className="mb-5"><h1 className="display text-[30px] sm:text-[38px]">{title}</h1>{children && <p className="text-soft mt-2 max-w-2xl">{children}</p>}</div>; }
export function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) { return <div className="min-w-0"><dt className="text-soft text-[13px]">{label}</dt><dd className="font-medium text-[14px] break-words">{value}</dd>{note && <dd className="text-soft text-[13px]">{note}</dd>}</div>; }

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, string])[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-5 overflow-x-auto">
      {items.map(([k, text]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)} className={`shrink-0 min-h-8 pointer-coarse:min-h-11 text-[14px] border-b ${value === k ? "border-accent text-ink" : "border-transparent text-soft hover:text-ink"}`}>{text}</button>)}
    </div>
  );
}
export function Price({ v, quote }: { v: number; quote: string }) { return <span title={`${v} ${quote}`}>{price(v)} {quote}</span>; }

export function Tx({ hash }: { hash: string }) {
  const { explorerUrl } = useConfig();
  if (hash.startsWith("demo-")) return <span className="text-soft">Demo entry</span>;
  return explorerUrl ? <a className="link font-mono text-[13px]" href={`${explorerUrl}/tx/${hash}`} target="_blank" rel="noreferrer">{short(hash)}</a> : <span className="font-mono text-[13px]" title={hash}>{short(hash)}</span>;
}
export function Addr({ a, you }: { a: string; you?: string | null }) { return <span className="font-mono text-[13px]" title={a}>{you && a.toLowerCase() === you.toLowerCase() ? "You" : short(a)}</span>; }
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button className="btn btn-quiet btn-small" aria-label={label} onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ } }}>{done ? "Copied" : "Copy"}</button>;
}

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[8px] border border-line bg-surface p-0 text-ink backdrop:bg-void/75">
      {open && <div className="p-4"><div className="flex items-center justify-between gap-4 mb-4"><h2 className="text-[15px]">{title}</h2><button className="btn btn-quiet btn-small" onClick={onClose}>Close</button></div>{children}</div>}
    </dialog>
  );
}
