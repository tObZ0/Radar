"use client";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn, fmtInt, timeAgo } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Headline with a hand-drawn ember stroke that writes itself under "Scribe observes." */
export function HeroHeadline() {
  const reduce = useReducedMotion();
  return (
    <h1 className="serif max-w-2xl text-[2.7rem] leading-[1.02] tracking-[-0.02em] sm:text-[3.7rem]">
      <motion.span className="block" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
        Bitcoin writes.
      </motion.span>
      <motion.span className="relative inline-block pb-2" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15, ease: EASE }}>
        <em className="text-ember-grad pr-1">Scribe observes.</em>
        <svg viewBox="0 0 400 24" preserveAspectRatio="none" className="absolute -bottom-1 left-0 h-[14px] w-full" aria-hidden>
          <motion.path
            d="M4 16 C 70 6, 130 20, 200 11 S 330 4, 396 13"
            fill="none"
            stroke="var(--ember)"
            strokeWidth="3"
            strokeLinecap="round"
            initial={{ pathLength: reduce ? 1 : 0, opacity: 0.9 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, delay: 0.55, ease: "easeInOut" }}
          />
        </svg>
      </motion.span>
    </h1>
  );
}

export type RibbonBlock = { height: number; hash: string; time: string; txCount: number; weight: number; runestones: number; inscriptions: number; pool: string | null };

const MAX_WEIGHT = 4_000_000;

/**
 * The last few indexed blocks as a chain of tiles. Fill height is the block's real weight as a share of
 * the 4M weight-unit limit; the dashed tile on the right is the mempool waiting for the next block.
 * Every number here comes from the database or the live mempool snapshot. Nothing is simulated.
 */
export function ChainRibbon({ blocks, mempoolTx, fastestFee }: { blocks: RibbonBlock[]; mempoolTx: number | null; fastestFee: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const ordered = [...blocks].sort((a, b) => a.height - b.height).slice(-5);
  const shown = hover !== null ? ordered.find((b) => b.height === hover) : ordered.at(-1);

  if (ordered.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-night-rule p-6 text-sm text-night-dim">
        The chain ribbon appears once the agent has indexed its first blocks.
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-2.5">
        <AnimatePresence initial={false} mode="popLayout">
          {ordered.map((b, i) => {
            const newest = i === ordered.length - 1;
            const fill = Math.min(1, b.weight / MAX_WEIGHT);
            return (
              <motion.div
                key={b.height}
                layout
                initial={{ opacity: 0, scale: 0.6, x: 30 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.7, x: -30 }}
                transition={{ duration: 0.55, ease: EASE, delay: newest ? 0 : 0.04 * i }}
                className={cn(i < ordered.length - 3 && "hidden sm:block")}
              >
                <Link
                  href={`/network/block/${b.height}`}
                  onMouseEnter={() => setHover(b.height)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(b.height)}
                  onBlur={() => setHover(null)}
                  aria-label={`Block ${b.height}, ${b.txCount} transactions, ${Math.round(fill * 100)}% full`}
                  className={cn(
                    "group relative flex aspect-square w-full flex-col justify-end overflow-hidden rounded-xl border bg-white/[0.04] transition-transform duration-200 hover:-translate-y-1",
                    newest ? "ember-glow border-transparent" : "border-night-rule hover:border-white/30",
                  )}
                >
                  <motion.span
                    className={cn("absolute inset-x-0 bottom-0", newest ? "bg-gradient-to-t from-ember to-ember-2/70" : "bg-gradient-to-t from-[#3f6fc0]/80 to-[#7aa2e0]/35")}
                    initial={{ height: 0 }}
                    animate={{ height: `${fill * 100}%` }}
                    transition={{ duration: 0.9, ease: EASE, delay: 0.2 + 0.05 * i }}
                  />
                  <span className="relative z-10 px-1.5 pb-1.5 font-mono text-[10.5px] leading-tight text-white/90 sm:text-[11px]">
                    {fmtInt(b.height)}
                    <span className="block text-[9.5px] text-white/60">{fmtInt(b.txCount)} tx</span>
                  </span>
                  {(b.runestones > 0 || b.inscriptions > 0) && (
                    <span className="absolute right-1.5 top-1.5 z-10 flex gap-0.5" aria-hidden>
                      {b.runestones > 0 && <span className="size-1.5 rounded-full bg-ember-2" />}
                      {b.inscriptions > 0 && <span className="size-1.5 rounded-full bg-[#9cc0ff]" />}
                    </span>
                  )}
                </Link>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* The next block: what's waiting in the mempool */}
        <div>
          <Link href="/network" className="relative flex aspect-square w-full flex-col justify-end rounded-xl" aria-label="Next block: mempool">
            <svg className="absolute inset-0 size-full" viewBox="0 0 72 72" preserveAspectRatio="none" aria-hidden>
              <rect x="1" y="1" width="70" height="70" rx="11" fill="none" stroke="var(--ember)" strokeOpacity=".7" strokeWidth="1.4" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" className="dash-march" />
            </svg>
            <span className="relative px-1.5 pb-1.5 font-mono text-[10.5px] leading-tight text-ember-2 sm:text-[11px]">
              next
              <span className="block text-[9.5px] text-night-dim">{mempoolTx !== null ? `${fmtInt(mempoolTx)} wait` : "mempool —"}</span>
            </span>
          </Link>
        </div>
      </div>

      {/* Readout for the hovered (or newest) block */}
      <div className="mt-4 min-h-[44px] border-t border-night-rule pt-3 text-[12.5px] text-night-dim">
        {shown && (
          <AnimatePresence mode="wait">
            <motion.div key={`${shown.height}-${hover === null}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="flex flex-wrap gap-x-4 gap-y-1">
              <span className="text-night-ink">
                Block <span className="font-mono">{fmtInt(shown.height)}</span>
              </span>
              <span>{timeAgo(shown.time)}</span>
              <span>{Math.round((shown.weight / MAX_WEIGHT) * 100)}% full</span>
              <span>
                <span className="mr-1 inline-block size-1.5 rounded-full bg-ember-2 align-middle" />
                {fmtInt(shown.runestones)} runestones
              </span>
              <span>
                <span className="mr-1 inline-block size-1.5 rounded-full bg-[#9cc0ff] align-middle" />
                {fmtInt(shown.inscriptions)} inscriptions
              </span>
              {shown.pool && <span>mined by {shown.pool}</span>}
              {hover === null && fastestFee !== null && <span className="text-ember-2">next block ≈ {fastestFee} sat/vB</span>}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

/** The latest block hash drifting across the top of the hero, faint, as a texture. */
export function HashDrift({ hash }: { hash: string | null }) {
  if (!hash) return null;
  const line = `${hash}  ·  `.repeat(4);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 overflow-hidden whitespace-nowrap font-mono text-[11px] tracking-[0.2em] text-white/[0.07] select-none" aria-hidden>
      <div className="hash-drift inline-block">
        {line}
        {line}
      </div>
    </div>
  );
}
