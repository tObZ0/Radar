"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { KIND_LABEL } from "@/lib/brand";
import { amount, pct, price, short } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";
import { useConfig } from "./providers";

/** Curve or sale progress, drawn as a filling lattice. */
export function Lattice({ bps, label = "Sold" }: { bps: number; label?: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bps / 100)} className="lattice relative w-full bg-[#d3c8d6]">
      <div className="absolute inset-y-0 left-0 bg-leaf" style={{ width: `${bps / 100}%` }} />
    </div>
  );
}

function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
const TINTS = [["#5e1b4b", "#e9c9dc"], ["#0b7564", "#bfe3da"], ["#23142a", "#cfc3d6"], ["#8a4b12", "#f3dcbf"], ["#2f4a7a", "#c9d6ec"]];
/** Project image, or a lattice tile derived from the token address. */
export function TokenImage({ token, size = 44 }: { token: { address: string; symbol: string; image: string | null }; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (token.image) return <img src={`/api/images/${token.image}`} alt="" width={size} height={size} className="shrink-0 rounded-[6px] object-cover bg-sunken" style={{ width: size, height: size }} />;
  const h = hash(token.address.toLowerCase());
  const [bg, fg] = TINTS[h % TINTS.length];
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0 rounded-[6px]" style={{ background: bg }}>
      {Array.from({ length: 13 }, (_, i) => { const row = Math.floor((i * 2) / 5), col = (i * 2) % 5; return (h >>> i) & 1 ? <path key={i} transform={`translate(${col * 8} ${row * 8})`} d="M4 0 8 4 4 8 0 4z" fill={fg} /> : null; })}
      <path d="M4 20 20 4l16 16-16 16z" fill="none" stroke={fg} strokeWidth="1.2" opacity=".7" />
    </svg>
  );
}

export function KindTag({ kind }: { kind: TokenSummary["kind"] }) {
  const d = { taxfree: "M1 11C5 10 8 7 11 1", taxed: "M1 11C5 10 8 7 11 1M1 6h4M3 4v4", fair: "M1 4h10M1 8h10" }[kind];
  return <span className="inline-flex items-center gap-1.5 text-[13px] text-soft whitespace-nowrap"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>{KIND_LABEL[kind]}</span>;
}

export function TokenCard({ t }: { t: TokenSummary }) {
  return (
    <Link href={`/token/${t.address}`} className="card flex flex-col gap-4 p-4 hover:border-plum transition-colors" data-testid="token-card">
      <div className="flex items-start gap-3 min-w-0">
        <TokenImage token={t} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate">{t.name}</div>
          <div className="flex items-center gap-3 text-[14px]"><span className="text-soft truncate">{t.symbol}</span><KindTag kind={t.kind} /></div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-[14px]">
        <div><dt className="text-soft text-[13px]">Market cap</dt><dd className="font-medium">{amount(t.marketCap)} {t.quote}</dd></div>
        <div><dt className="text-soft text-[13px]">24h volume</dt><dd className="font-medium">{amount(t.volume24h)} {t.quote}</dd></div>
      </dl>
      <div className="mt-auto">
        <Lattice bps={t.progressBps} />
        <div className="flex justify-between gap-2 text-[13px] mt-1.5">
          <span className={`whitespace-nowrap ${t.graduated ? "text-leaf font-medium" : ""}`}>{t.graduated ? "Graduated" : `${pct(t.progressBps)} sold`}</span>
          {t.kind === "taxed" && <span className="text-soft text-right">Pool tax {t.buyTaxBps / 100}% buy, {t.sellTaxBps / 100}% sell</span>}
        </div>
      </div>
    </Link>
  );
}
export function TokenGrid({ items }: { items: TokenSummary[] }) { return <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{items.map((t) => <TokenCard key={t.address} t={t} />)}</div>; }

export function Notice({ tone = "info", children, action }: { tone?: "info" | "bad" | "warn"; children: React.ReactNode; action?: React.ReactNode }) {
  const c = { info: "bg-sunken", bad: "bg-rust-tint text-rust", warn: "bg-amber-tint text-amber" }[tone];
  return <div role={tone === "bad" ? "alert" : undefined} className={`rounded-[6px] px-4 py-3 text-[14px] flex flex-wrap items-center gap-3 justify-between ${c}`}><div className="min-w-0 break-words">{children}</div>{action}</div>;
}
export function Loading({ rows = 3 }: { rows?: number }) { return <div role="status" aria-label="Loading" className="grid gap-3">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-16 rounded-[6px] bg-sunken animate-pulse" />)}</div>; }
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) { return <div className="rounded-[6px] border border-dashed border-[#b9aec0] px-5 py-10 text-center"><p className="font-semibold">{title}</p>{children && <div className="text-soft mt-1 text-[14px] max-w-md mx-auto">{children}</div>}</div>; }
export function QueryState({ q, rows, children }: { q: { isPending: boolean; error: Error | null; refetch: () => unknown }; rows?: number; children: React.ReactNode }) {
  if (q.isPending) return <Loading rows={rows} />;
  if (q.error) return <Notice tone="bad" action={<button className="btn btn-quiet btn-small text-ink" onClick={() => q.refetch()}>Try again</button>}>{q.error.message}</Notice>;
  return <>{children}</>;
}
export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) { return <div className="mb-7"><h1 className="text-[32px] sm:text-[38px]">{title}</h1>{children && <p className="text-soft mt-2 max-w-2xl">{children}</p>}</div>; }
export function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) { return <div className="min-w-0"><dt className="text-soft text-[13px]">{label}</dt><dd className="font-semibold text-[17px] break-words">{value}</dd>{note && <dd className="text-soft text-[13px]">{note}</dd>}</div>; }

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, string])[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5 overflow-x-auto pb-1 -mb-1">
      {items.map(([k, text]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)} className={`shrink-0 rounded-[5px] px-3 min-h-[36px] text-[14px] font-medium border ${value === k ? "bg-ink text-white border-ink" : "bg-surface border-line hover:border-ink"}`}>{text}</button>)}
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
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[8px] border border-line bg-surface p-0 text-ink backdrop:bg-ink/50">
      {open && <div className="p-5"><div className="flex items-center justify-between gap-4 mb-4"><h2 className="text-[20px]">{title}</h2><button className="btn btn-quiet btn-small" onClick={onClose}>Close</button></div>{children}</div>}
    </dialog>
  );
}
