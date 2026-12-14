"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { ago, int } from "@/lib/format";
import type { Blocks } from "@/lib/types";
import { cn } from "@/lib/cn";

type Block = Blocks["blocks"][number];

const C = 200; // centre of the 400×400 viewBox
const R0 = 96; // inner radius (bars start here)
const LEN = 84; // max bar length
const GAP = 2; // surface gap between stacked segments

export function useBlocks(n: number) {
  return useQuery({ queryKey: ["blocks", n], queryFn: () => api<Blocks>(`/api/blocks?limit=${n}`), refetchInterval: 60_000 });
}

/** Annular sector pointing straight up, `w` radians wide, between radii a and b. */
function sector(a: number, b: number, w: number) {
  const p = (r: number, t: number) => `${(C + r * Math.sin(t)).toFixed(2)} ${(C - r * Math.cos(t)).toFixed(2)}`;
  const h = w / 2;
  return `M${p(a, -h)}L${p(b, -h)}A${b} ${b} 0 0 1 ${p(b, h)}L${p(a, h)}A${a} ${a} 0 0 0 ${p(a, -h)}Z`;
}

/**
 * The latest indexed blocks as a ring. Every value is read from the index:
 * bar length = rune transactions in the block (linear, max of the window),
 * split into mint transactions and transfers & other; a dot marks etchings.
 */
export function BlockRing({ count = 36, className, compact }: { count?: number; className?: string; compact?: boolean }) {
  const q = useBlocks(count);
  const blocks = q.data?.blocks ?? [];
  const [focus, setFocus] = useState<number | null>(null);
  const tip = blocks[0]?.height ?? 0;
  const step = (2 * Math.PI) / count;
  const max = useMemo(() => Math.max(1, ...blocks.map((b) => b.runeTxs)), [blocks]);
  const shown = blocks.find((b) => b.height === focus) ?? blocks[0];

  return (
    <div className={cn("relative", className)}>
      <svg viewBox="0 0 400 400" className="block h-auto w-full" role="group" aria-label={blocks.length ? `Rune activity in the latest ${blocks.length} indexed blocks, up to block ${tip}` : "Rune activity by block"}>
        {/* dial: one tick per slot, a longer tick every 6 blocks (~1 hour) */}
        {Array.from({ length: count }, (_, i) => (
          <line key={i} x1={C} y1={C - R0 + 10} x2={C} y2={C - R0 + (i % 6 === 0 ? 2 : 6)} stroke="var(--color-line-strong)" strokeWidth={i === 0 ? 1.6 : 1} transform={`rotate(${(i * 360) / count} ${C} ${C})`} />
        ))}
        <circle cx={C} cy={C} r={R0 - 16} fill="none" stroke="var(--color-line)" strokeWidth="1" />
        <circle cx={C} cy={C} r={R0 + LEN + 14} fill="none" stroke="var(--color-line)" strokeWidth="1" strokeDasharray="1 5" />

        {blocks.map((b) => {
          const slot = tip - b.height;
          if (slot < 0 || slot >= count) return null;
          const w = step * 0.62;
          const total = (b.runeTxs / max) * LEN;
          const mint = b.runeTxs ? (b.mintTxs / b.runeTxs) * total : 0;
          const rest = total - mint;
          const deg = (slot * 360) / count;
          const active = shown?.height === b.height;
          const dim = focus !== null && !active;
          return (
            <g
              key={b.height}
              className="rc-ring-slot outline-none"
              style={{ transform: `rotate(${deg}deg)`, transformOrigin: `${C}px ${C}px`, transformBox: "view-box", transition: "transform 900ms cubic-bezier(.2,.7,.2,1), opacity 200ms", opacity: dim ? 0.35 : 1 }}
              tabIndex={0}
              role="img"
              aria-label={`Block ${b.height}: ${b.runeTxs} rune transactions, ${b.mintTxs} with mints, ${b.etchings} etchings`}
              onMouseEnter={() => setFocus(b.height)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(b.height)}
              onBlur={() => setFocus(null)}
            >
              <path d={sector(R0 - 18, R0 + LEN + 18, step)} fill="transparent" />
              {mint > 0.5 && <path d={sector(R0, R0 + mint, w)} fill="var(--color-s1)" />}
              {rest > 0.5 && <path d={sector(R0 + mint + (mint > 0.5 ? GAP : 0), R0 + Math.max(total, mint + GAP + 0.5), w)} fill="var(--color-s2)" />}
              {b.runeTxs === 0 && <path d={sector(R0, R0 + 1.5, w)} fill="var(--color-line-strong)" />}
              {b.etchings > 0 && <circle cx={C} cy={C - (R0 + total + 9)} r={4} fill="var(--color-s3)" stroke="var(--color-surface)" strokeWidth={2} />}
              {active && <path d={sector(R0 - 14, R0 - 11, w)} fill="var(--color-ink)" />}
            </g>
          );
        })}
      </svg>

      {/* centre readout */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="w-[38%] text-center" aria-live="polite">
          {q.isError ? (
            <p className="text-xs text-muted">Block data unavailable</p>
          ) : !shown ? (
            <p className="text-xs text-faint">{q.isLoading ? "Reading blocks…" : "No blocks indexed yet"}</p>
          ) : (
            <>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">{shown.height === tip ? "Latest block" : `${tip - shown.height} blocks ago`}</div>
              <div className={cn("tnum font-semibold tracking-tight text-ink", compact ? "text-xl" : "text-2xl sm:text-3xl")}>{int(shown.height)}</div>
              <div className="tnum mt-0.5 text-[11px] text-muted">{ago(shown.time)}</div>
              <div className="tnum mt-2 text-sm text-ink"><span className="font-semibold">{int(shown.runeTxs)}</span> <span className="text-muted">rune txs</span></div>
              {!compact && shown.topRune && <div className="mt-1 truncate text-[11px] text-faint">Most active: <span className="text-muted">{shown.topRune.spacedName}</span></div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function RingLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted", className)}>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-s1" />Mint transactions</span>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-s2" />Transfers &amp; other</span>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-s3" />Block with etchings</span>
    </div>
  );
}

/** Horizontal strip of the latest blocks with their numbers, for narrow layouts and as a table-like companion. */
export function BlockStrip({ count = 12, className }: { count?: number; className?: string }) {
  const q = useBlocks(count);
  const blocks = q.data?.blocks ?? [];
  const max = Math.max(1, ...blocks.map((b) => b.runeTxs));
  if (q.isError) return <p className={cn("text-xs text-muted", className)}>Block data unavailable.</p>;
  return (
    <ol className={cn("grid auto-cols-[minmax(92px,1fr)] grid-flow-col gap-2 overflow-x-auto pb-1", className)}>
      {blocks.map((b, i) => (
        <li key={b.height} className={cn("rc-block-in rounded-md bg-raised p-2.5 shadow-[inset_0_0_0_1px_var(--color-line)]", i === 0 && "shadow-[inset_0_0_0_1px_var(--color-accent)]")}>
          <div className="tnum font-mono text-[11px] text-muted">{b.height}</div>
          <div className="mt-2 flex h-10 items-end gap-0.5" aria-hidden>
            <div className="w-full rounded-t-[3px] bg-s1" style={{ height: `${(b.mintTxs / max) * 100}%` }} />
            <div className="w-full rounded-t-[3px] bg-s2" style={{ height: `${((b.runeTxs - b.mintTxs) / max) * 100}%` }} />
          </div>
          <div className="tnum mt-1.5 text-xs text-ink">{int(b.runeTxs)} <span className="text-faint">txs</span></div>
          <div className="truncate text-[10px] text-faint">{b.topRune ? <Link href={`/runes/${encodeURIComponent(b.topRune.id)}`} className="hover:text-muted">{b.topRune.spacedName}</Link> : "no rune activity"}</div>
        </li>
      ))}
    </ol>
  );
}

/** Table companion to the ring: the same per-block numbers, readable without colour. */
export function BlockTable({ count = 8, className }: { count?: number; className?: string }) {
  const q = useBlocks(36);
  const blocks = (q.data?.blocks ?? []).slice(0, count);
  if (q.isError) return <p className={cn("text-sm text-muted", className)}>Block data unavailable.</p>;
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[440px] text-sm">
        <thead>
          <tr className="text-left text-[11px] text-faint">
            <th className="pb-2 font-normal">Block</th>
            <th className="pb-2 font-normal">Age</th>
            <th className="pb-2 text-right font-normal">Rune txs</th>
            <th className="pb-2 text-right font-normal">Mint txs</th>
            <th className="pb-2 text-right font-normal">Etchings</th>
            <th className="pb-2 pl-4 font-normal">Most active</th>
          </tr>
        </thead>
        <tbody>
          {blocks.map((b, i) => (
            <tr key={b.height} className={cn("border-t border-line", i === 0 && "rc-block-in")}>
              <td className="tnum py-2 font-mono text-xs text-ink">{b.height}</td>
              <td className="py-2 text-xs text-muted">{ago(b.time)}</td>
              <td className="tnum py-2 text-right">{int(b.runeTxs)}</td>
              <td className="tnum py-2 text-right text-muted">{int(b.mintTxs)}</td>
              <td className="tnum py-2 text-right text-muted">{b.etchings ? <span className="text-s3">{b.etchings}</span> : 0}</td>
              <td className="max-w-[160px] truncate py-2 pl-4 text-xs">{b.topRune ? <Link href={`/runes/${encodeURIComponent(b.topRune.id)}`} className="text-muted hover:text-accent">{b.topRune.spacedName}</Link> : <span className="text-faint">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
