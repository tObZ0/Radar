"use client";
import { motion } from "motion/react";
import { Check, Loader2, X } from "lucide-react";
import { useApi } from "@/lib/client/api";
import type { AnalysisStatus } from "@/lib/client/types";
import { Panel, ErrorNote } from "@/components/ui/primitives";
import { cn, short } from "@/lib/utils";

/** Live view of the analysis pipeline, stage by stage, polled from the job record. */
export function AnalysisProgress({ id, address, network, onDone }: { id: string; address: string; network: string; onDone: () => void }) {
  const { data, error } = useApi<AnalysisStatus>(["analysis", id], `/api/analyses/${id}`, {
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      if (s === "COMPLETE" || s === "FAILED") {
        if (s === "COMPLETE") setTimeout(onDone, 300);
        return false;
      }
      return 700;
    },
  });
  const current = data?.stages.findIndex((s) => s.key === data.stage) ?? -1;
  return (
    <Panel className="mx-auto mt-6 max-w-xl p-5">
      <div className="label-caps">Investigating</div>
      <div className="mono mt-1 text-[15px] text-fg">{short(address, 10)}</div>
      <div className="mt-0.5 text-xs text-muted">on {network}</div>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-line">
        <motion.div className="h-full bg-accent" initial={{ width: 0 }} animate={{ width: `${data?.progress ?? 2}%` }} transition={{ duration: 0.4 }} />
      </div>
      <ol className="mt-4 space-y-1.5">
        {(data?.stages ?? []).map((s, i) => {
          const done = data!.status === "COMPLETE" || i < current;
          const active = i === current && data!.status === "RUNNING";
          const failed = data!.status === "FAILED" && i === current;
          return (
            <li key={s.key} className={cn("flex items-center gap-2.5 text-[12.5px]", done ? "text-fg-2" : active ? "text-fg" : "text-faint")}>
              <span className="grid size-4 place-items-center">
                {failed ? <X className="size-3.5 text-down" /> : done ? <Check className="size-3.5 text-up" /> : active ? <Loader2 className="size-3.5 animate-spin text-accent" /> : <span className="size-1.5 rounded-full bg-line-strong" />}
              </span>
              {s.label}
              {active && data?.detail && data.detail !== s.label ? <span className="truncate text-[11px] text-muted">· {data.detail}</span> : null}
            </li>
          );
        })}
      </ol>
      {data?.status === "QUEUED" ? <p className="mt-3 text-xs text-muted">Queued. Waiting for a worker…</p> : null}
      {data?.status === "FAILED" ? <ErrorNote className="mt-4" error={{ message: data.error ?? "Analysis failed", code: data.errorCode ?? undefined }} /> : null}
      <ErrorNote className="mt-4" error={error} />
    </Panel>
  );
}
