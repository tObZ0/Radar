"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import type { NetworkContext, Score } from "@radar/dna";
import { Meter, Tip } from "@/components/ui/primitives";
import { cn, fmtPct } from "@/lib/utils";
import { ConfidenceBadge, EvidenceList } from "./bits";

const ORDER = ["profitability", "earlyEntry", "discipline", "consistency", "accumulation", "activity"] as const;

export function scoreTone(v: number | null) {
  if (v === null) return "text-muted";
  return v >= 70 ? "text-up" : v >= 45 ? "text-fg" : "text-warn";
}

export function ScoreGrid({ scores, network }: { scores: Record<string, Score>; network: NetworkContext }) {
  const [open, setOpen] = useState<string | null>(null);
  const sel = open ? scores[open] : null;
  return (
    <div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-3 xl:grid-cols-6">
        {ORDER.map((k) => {
          const s = scores[k]!;
          return (
            <button key={k} onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k} className={cn("group bg-panel px-3.5 py-3 text-left transition-colors hover:bg-hover/60", open === k && "bg-elevated")}>
              <div className="flex items-center justify-between">
                <span className="label-caps">{s.label}</span>
                <ChevronDown className={cn("size-3 text-faint transition-transform", open === k && "rotate-180")} />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className={cn("num text-[26px] font-semibold leading-none tracking-tight", scoreTone(s.value))}>{s.value ?? "—"}</span>
                <span className="text-[11px] text-faint">{s.value === null ? "not scored" : "/ 100"}</span>
              </div>
              <Meter value={s.value} className="mt-2.5" tone={s.value !== null && s.value >= 70 ? "bg-up" : "bg-accent"} />
              <div className="mt-2 flex items-center justify-between text-[10.5px] text-muted">
                <span className={cn(s.confidence === "high" ? "text-up" : s.confidence === "medium" ? "text-fg-2" : s.confidence === "low" ? "text-warn" : "text-faint")}>{s.confidence === "insufficient" ? "insufficient data" : `${s.confidence} conf.`}</span>
                <Tip content={`Coverage: share of this score's inputs that had data. Sample: ${s.sampleSize} observations.`}>
                  <span className="num cursor-help">
                    cov {fmtPct(s.coverage)} · n={s.sampleSize}
                  </span>
                </Tip>
              </div>
            </button>
          );
        })}
      </div>
      <AnimatePresence initial={false}>
        {sel ? (
          <motion.div key={sel.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
            <ScoreDetail s={sel} network={network} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function ScoreDetail({ s, network }: { s: Score; network: NetworkContext }) {
  return (
    <div className="mt-2 grid gap-4 rounded-lg border border-line bg-panel p-4 lg:grid-cols-[1.1fr_1fr]">
      <div>
        <div className="flex items-center gap-2">
          <h3 className="text-[13px] font-medium">{s.label} score</h3>
          <ConfidenceBadge c={s.confidence} />
        </div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-2">{s.explanation}</p>
        <div className="mt-3 space-y-2">
          {s.components.map((c) => (
            <div key={c.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="text-fg-2">{c.label}</span>
                <span className="truncate text-[11px] text-muted">{c.raw}</span>
              </div>
              <span className={cn("num w-14 text-right text-xs", c.value === null ? "text-faint" : "text-fg")}>{c.value === null ? "n/a" : Math.round(c.value)}</span>
              <Meter value={c.value} className="col-span-1" />
              <span className="num w-14 text-right text-[10.5px] text-faint">w {Math.round(c.weight * 100)}%</span>
            </div>
          ))}
        </div>
        <p className="mt-3 rounded-md bg-panel-2 px-2.5 py-2 text-[11.5px] leading-relaxed text-muted">
          <span className="font-medium text-fg-2">Method. </span>
          {s.method}
        </p>
        <p className="mt-2 text-[11px] text-faint">Scores describe the analysed history only. They are not predictions or guarantees.</p>
      </div>
      <div>
        <div className="label-caps mb-1.5">Supporting transactions</div>
        <EvidenceList evidence={s.evidence} network={network} max={8} />
      </div>
    </div>
  );
}
