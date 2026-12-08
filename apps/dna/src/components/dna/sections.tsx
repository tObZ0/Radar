"use client";
import { useState } from "react";
import { Check, ChevronRight, Lock, X } from "lucide-react";
import type { BehaviorFinding, Classification, MetricValue, NetworkContext } from "@radar/dna";
import { Badge, Panel, PanelHeader, Tip } from "@/components/ui/primitives";
import { cn, fmtDuration, fmtNum, fmtPct, fmtUsd } from "@/lib/utils";
import { ConfidenceBadge, EvidenceList, Unavailable } from "./bits";

export function fmtMetric(m: Pick<MetricValue, "value" | "unit" | "reason">) {
  if (m.value === null) return <Unavailable reason={m.reason} />;
  const v = m.value;
  switch (m.unit) {
    case "usd":
      return fmtUsd(v);
    case "pct":
      return fmtPct(v, 0);
    case "ratio":
      return v.toFixed(2);
    case "seconds":
      return fmtDuration(v);
    case "days":
      return `${fmtNum(v, 1)}d`;
    case "hours":
      return `${fmtNum(v, 1)}h`;
    case "per-week":
      return `${fmtNum(v, 1)}/wk`;
    case "per-day":
      return `${fmtNum(v, 2)}/day`;
    case "score":
      return fmtNum(v);
    default:
      return fmtNum(v, Number.isInteger(v) ? 0 : 2);
  }
}

export function Classifications({ items, network }: { items: Classification[]; network: NetworkContext }) {
  const [open, setOpen] = useState<string | null>(items[0]?.key ?? null);
  return (
    <Panel>
      <PanelHeader title="Classification" subtitle="Labels assigned by explicit rules over the metrics. Click a label to see the criteria it met." />
      {!items.length ? (
        <p className="px-4 py-6 text-xs text-muted">No label criteria were met. The wallet does not match any defined behaviour pattern with enough evidence.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((c) => (
            <li key={c.key}>
              <button onClick={() => setOpen(open === c.key ? null : c.key)} aria-expanded={open === c.key} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-hover/40">
                <ChevronRight className={cn("size-3.5 text-faint transition-transform", open === c.key && "rotate-90")} />
                <span className={cn("text-[13px] font-medium", c.key === "smart-money-candidate" ? "text-violet" : "text-fg")}>{c.label}</span>
                <ConfidenceBadge c={c.confidence} className="ml-auto" />
              </button>
              {open === c.key ? (
                <div className="grid gap-4 px-4 pb-4 pl-10 lg:grid-cols-2">
                  <div>
                    <p className="text-[12.5px] leading-relaxed text-fg-2">{c.rationale}</p>
                    <ul className="mt-2.5 max-w-sm space-y-1">
                      {c.criteria.map((k) => (
                        <li key={k.metric} className="flex items-center gap-2 text-xs">
                          {k.passed ? <Check className="size-3 text-up" /> : <X className="size-3 text-faint" />}
                          <span className={k.passed ? "text-fg-2" : "text-muted"}>{k.metric}</span>
                          <span className="num ml-auto text-fg">{k.display}</span>
                          {k.thresholdDisplay ? <span className="num w-16 text-right text-[11px] text-faint">{k.thresholdDisplay}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <EvidenceList evidence={c.evidence} network={network} max={5} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const DIM_ORDER = ["entryTiming", "exitTiming", "accumulation", "holding", "sizing", "consistency", "risk", "activityChange"];

export function BehaviorDna({ findings, network, gated }: { findings: BehaviorFinding[]; network: NetworkContext; gated: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const byKey = new Map(findings.map((f) => [f.key, f]));
  const sel = open ? byKey.get(open as BehaviorFinding["key"]) : undefined;
  return (
    <Panel>
      <PanelHeader title="Behavioral DNA" subtitle="Eight dimensions, each derived from the wallet's own trades. Open a dimension for the metrics and transactions behind it." />
      <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
        {DIM_ORDER.map((k) => {
          const f = byKey.get(k as BehaviorFinding["key"]);
          if (!f)
            return (
              <div key={k} className="flex min-h-[112px] flex-col bg-panel p-3.5">
                <span className="label-caps">{k.replace(/([A-Z])/g, " $1")}</span>
                <span className="mt-auto flex items-center gap-1.5 text-xs text-faint">
                  <Lock className="size-3" /> {gated ? "Pro: advanced behaviour dimension" : "Not available"}
                </span>
              </div>
            );
          return (
            <button key={k} onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k} className={cn("flex min-h-[112px] flex-col bg-panel p-3.5 text-left transition-colors hover:bg-hover/50", open === k && "bg-elevated")}>
              <div className="flex w-full items-center justify-between">
                <span className="label-caps">{f.title}</span>
                <span className={cn("size-1.5 rounded-full", f.confidence === "high" ? "bg-up" : f.confidence === "medium" ? "bg-accent" : f.confidence === "low" ? "bg-warn" : "bg-line-strong")} title={`${f.confidence} confidence`} />
              </div>
              <span className="mt-1.5 text-[13.5px] font-medium text-fg">{f.verdict}</span>
              <span className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-muted">{f.summary}</span>
            </button>
          );
        })}
      </div>
      {sel ? (
        <div className="grid gap-4 border-t border-line p-4 lg:grid-cols-[1fr_1fr]">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[13px] font-medium">
                {sel.title}: <span className="text-fg-2">{sel.verdict}</span>
              </h3>
              <ConfidenceBadge c={sel.confidence} />
            </div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-2">{sel.summary}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
              {sel.metrics.map((m) => (
                <div key={m.key} className="flex items-baseline justify-between gap-2 border-b border-line/60 pb-1 text-xs">
                  <dt className="text-muted">{m.label}</dt>
                  <dd className="num text-fg">{fmtMetric(m)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <div className="label-caps mb-1.5">Linked transactions</div>
            <EvidenceList evidence={sel.evidence} network={network} />
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

export function KeyFacts({ items }: { items: { label: string; value: React.ReactNode; sub?: React.ReactNode; hint?: string; tone?: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4 xl:grid-cols-8">
      {items.map((i) => (
        <div key={i.label} className="bg-panel px-3.5 py-3">
          <div className="label-caps truncate">
            {i.hint ? (
              <Tip content={i.hint}>
                <span className="cursor-help border-b border-dotted border-faint">{i.label}</span>
              </Tip>
            ) : (
              i.label
            )}
          </div>
          <div className={cn("num mt-1 truncate text-[16px] font-medium text-fg", i.tone)}>{i.value}</div>
          {i.sub ? <div className="mt-0.5 truncate text-[11px] text-muted">{i.sub}</div> : null}
        </div>
      ))}
    </div>
  );
}

export function LockedPanel({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <Panel className="dot-grid">
      <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
        <Lock className="size-4 text-faint" />
        <p className="text-[13px] font-medium text-fg-2">{title} is a Pro feature</p>
        <p className="max-w-md text-xs text-muted">{children ?? "Every Pro feature is unlocked on the Demo network so you can evaluate it. On live networks it requires Wallet DNA Pro."}</p>
        <Badge tone="violet">Pro</Badge>
      </div>
    </Panel>
  );
}
