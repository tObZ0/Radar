"use client";
import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { EvidenceRef, NetworkContext } from "@radar/dna";
import { api, ApiError, useApi } from "@/lib/client/api";
import { Badge, Button, ErrorNote, Panel, PanelHeader, Skeleton, Tip } from "@/components/ui/primitives";
import { fmtDate } from "@/lib/utils";
import { TxLink } from "./bits";

interface AiReport {
  headline: string;
  sections: { title: string; paragraphs: { text: string; citations: string[] }[] }[];
  caveats: string[];
  model: string;
  generatedAt: string;
  rejected: number;
  evidence: Record<string, EvidenceRef>;
}

/** AI explanation layer: prose generated from the evidence pack, every paragraph cited and validated server-side. */
export function AiExplain({ network, address, net }: { network: string; address: string; net: NetworkContext }) {
  const q = useApi<{ report: AiReport | null; configured: boolean; allowed: boolean }>(["ai", network, address], `/api/profiles/${network}/${address}/explain`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  async function gen() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/profiles/${network}/${address}/explain`, { method: "POST" });
      await q.refetch();
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
    }
  }
  const r = q.data?.report;
  return (
    <Panel>
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5 text-violet" /> Analyst explanation
          </span>
        }
        subtitle="Written by Claude from the computed metrics only. The deterministic engine remains the source of truth; every paragraph cites the metrics or transactions it relies on."
        right={
          !r && q.data ? (
            <Button size="sm" variant="secondary" onClick={gen} disabled={busy || !q.data.configured || !q.data.allowed}>
              {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate
            </Button>
          ) : null
        }
      />
      <div className="px-4 py-3.5">
        {q.isLoading ? <Skeleton className="h-16" /> : null}
        {q.data && !q.data.configured ? <p className="text-xs text-muted">AI explanations are disabled on this instance (no ANTHROPIC_API_KEY configured). All scores, labels and findings above are computed without AI.</p> : null}
        {q.data && q.data.configured && !q.data.allowed && !r ? <p className="text-xs text-muted">AI reports are a Pro feature on live networks (available on the Demo network for evaluation).</p> : null}
        {busy ? <p className="text-xs text-muted">Generating. This takes a few seconds…</p> : null}
        <ErrorNote error={err} />
        {r ? (
          <article className="space-y-3.5">
            <h3 className="text-[14px] font-medium leading-snug text-fg">{r.headline}</h3>
            {r.sections.map((s) => (
              <section key={s.title}>
                <h4 className="label-caps mb-1">{s.title}</h4>
                {s.paragraphs.map((p, i) => (
                  <p key={i} className="mb-1.5 text-[12.5px] leading-relaxed text-fg-2">
                    {p.text}{" "}
                    {p.citations.map((c) => {
                      const e = r.evidence[c];
                      return e ? (
                        <Tip key={c} content={<span>{e.label} · {fmtDate(e.timestamp)}</span>}>
                          <span className="ml-0.5 inline-block align-baseline">
                            <TxLink hash={e.hash} network={net} className="rounded border border-line px-1 text-[10px]">
                              {c}
                            </TxLink>
                          </span>
                        </Tip>
                      ) : (
                        <span key={c} className="mono ml-0.5 rounded border border-line px-1 text-[10px] text-muted">
                          {c.replace("M:", "")}
                        </span>
                      );
                    })}
                  </p>
                ))}
              </section>
            ))}
            {r.caveats.length ? (
              <ul className="list-disc space-y-0.5 pl-4 text-[11.5px] text-muted">
                {r.caveats.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-[10.5px] text-faint">
              <Badge tone="violet">AI-written</Badge>
              <span>{r.model}</span>
              <span>· {fmtDate(r.generatedAt, true)}</span>
              {r.rejected ? <span>· {r.rejected} uncited paragraph(s) removed by validation</span> : null}
            </div>
          </article>
        ) : null}
      </div>
    </Panel>
  );
}
