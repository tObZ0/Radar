"use client";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export interface Finding {
  id: string;
  title: string;
  severity: "info" | "low" | "medium" | "high" | "critical";
  description: string;
  evidence: string[];
  method: string;
  limitations: string;
  references: { label: string; url: string }[];
}

export interface RiskReport {
  chainId: number;
  address: string;
  analyzedAt: string;
  isContract: boolean;
  bytecodeSize: number;
  proxy: { kind: string | null; implementation?: string; admin?: string };
  owner: { address: string | null; renounced: boolean; readable: boolean };
  findings: Finding[];
  score: { value: number; max: number; breakdown: { id: string; points: number }[]; disclaimer: string };
  sources: string[];
}

const tone = { info: "neutral", low: "info", medium: "warn", high: "danger", critical: "danger" } as const;

export function SeverityBadge({ s }: { s: Finding["severity"] }) {
  return (
    <Badge tone={tone[s]} className="uppercase">
      {s}
    </Badge>
  );
}

export function FindingsList({ findings }: { findings: Finding[] }) {
  if (!findings.length) return <p className="p-4 text-sm text-muted">No risk indicators were detected by the checks RADAR ran. This is not a guarantee of safety.</p>;
  return (
    <ul className="divide-y divide-border" data-testid="findings">
      {findings.map((f) => (
        <li key={f.id} className="px-4 py-3">
          <details>
            <summary className="flex cursor-pointer list-none items-center gap-2">
              <SeverityBadge s={f.severity} />
              <span className="text-sm font-medium">{f.title}</span>
              <span className="ml-auto font-mono text-[10px] text-muted">{f.method}</span>
            </summary>
            <div className="mt-3 space-y-2 pl-1 text-sm">
              <p className="text-muted">{f.description}</p>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Evidence</div>
                <ul className="mt-1 space-y-0.5 font-mono text-xs">
                  {f.evidence.map((e) => (
                    <li key={e} className="break-all">
                      {e}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Limitations</div>
                <p className="text-xs text-muted">{f.limitations}</p>
              </div>
              {!!f.references.length && (
                <div className="flex flex-wrap gap-3 text-xs">
                  {f.references.map((r) => (
                    <a key={r.url} href={r.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary hover:underline">
                      {r.label} <ExternalLink className="size-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

export function ScoreCard({ r }: { r: RiskReport }) {
  const pct = Math.min(1, r.score.value / r.score.max);
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="num text-3xl font-semibold">{r.score.value}</span>
        <span className="text-xs text-muted">indicator points</span>
      </div>
      <div className="mt-2 h-1.5 rounded bg-surface-2">
        <div className="h-1.5 rounded" style={{ width: `${pct * 100}%`, background: pct > 0.4 ? "var(--danger)" : pct > 0.15 ? "var(--warn)" : "var(--ok)" }} />
      </div>
      <p className="mt-2 text-[11px] text-muted">{r.score.disclaimer}</p>
      {!!r.score.breakdown.filter((b) => b.points).length && (
        <ul className="mt-2 space-y-0.5 font-mono text-[11px] text-muted">
          {r.score.breakdown
            .filter((b) => b.points)
            .map((b) => (
              <li key={b.id}>
                +{b.points} {b.id}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
