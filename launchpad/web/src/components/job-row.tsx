"use client";
import Link from "next/link";
import { Badge, Mono } from "./ui";
import { useJob } from "@/lib/jobs";
import { txUrl } from "@/lib/config";
import { relative, short } from "@/lib/format";
import type { StoredJob } from "@/lib/vault";

export function JobRow({ j, relayerUrl }: { j: StoredJob; relayerUrl?: string }) {
  const q = useJob(j, relayerUrl);
  const s = q.data?.status;
  const tone = s === "confirmed" ? "ok" : s === "failed" ? "bad" : s ? "violet" : "neutral";
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-ink-900 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="truncate text-[13.5px] font-medium text-fg">{j.label}</div>
        <div className="mt-0.5 text-[12px] text-fg-faint">
          {j.kind} · {relative(j.createdAt / 1000)}
          {q.data?.error && <span className="text-bad"> · {q.data.error}</span>}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {q.data?.txHash &&
          (txUrl(q.data.txHash) ? (
            <a href={txUrl(q.data.txHash)!} target="_blank" rel="noreferrer noopener" className="font-mono text-[12px] text-violet-300">{short(q.data.txHash, 6)} ↗</a>
          ) : (
            <Mono className="text-fg-muted">{short(q.data.txHash, 6)}</Mono>
          ))}
        {q.data?.launchId && <Link href={`/launches/${q.data.launchId}`} className="text-[12px] text-violet-300 hover:text-violet-200">#{q.data.launchId}</Link>}
        <Badge tone={tone} dot={s === "pending" || s === "submitted"}>{q.isError ? "unknown" : s ?? "…"}</Badge>
      </div>
    </div>
  );
}
