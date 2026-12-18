"use client";
import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "../button";
import { useSubmit, FormMessage, Field, Toggle } from "./forms";

type Cfg = {
  paused: boolean;
  blockPollMs: number;
  networkPollMs: number;
  analysisPollMs: number;
  publishPollMs: number;
  treasuryPollMs: number;
  observationMinScore: number;
  postMinScore: number;
  autoPublish: boolean;
  minPostIntervalMin: number;
  maxPostsPerDay: number;
  useLlmWriter: boolean;
  detectorConfig: Record<string, number>;
};

export function PauseControl({ paused: initial }: { paused: boolean }) {
  const { busy, msg, submit } = useSubmit();
  const [paused, setPaused] = useState(initial);
  useEffect(() => {
    setPaused(initial);
  }, [initial]);
  const toggle = async () => {
    const next = !paused;
    if (await submit("/api/agent/control", "POST", { action: next ? "pause" : "resume" }, next ? "Paused" : "Resumed")) setPaused(next);
  };
  return (
    <div className="flex items-center gap-3">
      <Button variant={paused ? "primary" : "outline"} disabled={busy} onClick={toggle}>
        {paused ? <Play /> : <Pause />} {paused ? "Resume agent" : "Pause agent"}
      </Button>
      <FormMessage msg={msg} />
    </div>
  );
}

const sec = (ms: number) => Math.round(ms / 1000);

export function AgentConfig({ cfg, defaults, xReady }: { cfg: Cfg; defaults: Record<string, number>; xReady: boolean }) {
  const [f, setF] = useState({
    blockPoll: sec(cfg.blockPollMs),
    networkPoll: sec(cfg.networkPollMs),
    analysisPoll: sec(cfg.analysisPollMs),
    publishPoll: sec(cfg.publishPollMs),
    treasuryPoll: sec(cfg.treasuryPollMs),
    observationMinScore: cfg.observationMinScore,
    postMinScore: cfg.postMinScore,
    autoPublish: cfg.autoPublish,
    minPostIntervalMin: cfg.minPostIntervalMin,
    maxPostsPerDay: cfg.maxPostsPerDay,
    useLlmWriter: cfg.useLlmWriter,
  });
  const [det, setDet] = useState<Record<string, number>>({ ...defaults, ...cfg.detectorConfig });
  const { busy, msg, submit } = useSubmit();
  const num = (k: keyof typeof f) => ({ value: String(f[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) }), type: "number", className: "field h-9 text-sm tnum" });

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit("/api/agent/config", "PATCH", {
          blockPollMs: f.blockPoll * 1000,
          networkPollMs: f.networkPoll * 1000,
          analysisPollMs: f.analysisPoll * 1000,
          publishPollMs: f.publishPoll * 1000,
          treasuryPollMs: f.treasuryPoll * 1000,
          observationMinScore: f.observationMinScore,
          postMinScore: f.postMinScore,
          autoPublish: f.autoPublish,
          minPostIntervalMin: f.minPostIntervalMin,
          maxPostsPerDay: f.maxPostsPerDay,
          useLlmWriter: f.useLlmWriter,
          detectorConfig: det,
        });
      }}
    >
      <fieldset>
        <legend className="eyebrow mb-3">Intervals (seconds)</legend>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          <Field label="Block follow"><input {...num("blockPoll")} min={10} /></Field>
          <Field label="Network"><input {...num("networkPoll")} min={30} /></Field>
          <Field label="Analysis"><input {...num("analysisPoll")} min={5} /></Field>
          <Field label="Publishing"><input {...num("publishPoll")} min={30} /></Field>
          <Field label="Treasury sync"><input {...num("treasuryPoll")} min={60} /></Field>
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Significance</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Write an observation at score ≥" hint="Below this, events are recorded as routine and Scribe stays silent."><input {...num("observationMinScore")} min={0} max={100} /></Field>
          <Field label="Draft a post at score ≥" hint="Drafts always wait for human review."><input {...num("postMinScore")} min={0} max={100} /></Field>
        </div>
      </fieldset>
      <fieldset>
        <legend className="eyebrow mb-3">Detector thresholds</legend>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Object.keys(defaults).map((k) => (
            <Field key={k} label={k.replace(/([A-Z])/g, " $1").toLowerCase()} hint={`default ${defaults[k]}`}>
              <input type="number" step="any" min={0} value={det[k] ?? ""} onChange={(e) => setDet({ ...det, [k]: Number(e.target.value) })} className="field h-9 text-sm tnum" />
            </Field>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="eyebrow mb-3">Writing and publishing</legend>
        <Toggle label="Use the language model to write observations" hint="Model output is rejected unless every number and id in it appears in the verified facts. Falls back to templates." checked={f.useLlmWriter} onChange={(v) => setF({ ...f, useLlmWriter: v })} />
        <Toggle label="Publish approved posts automatically" hint={xReady ? "Only posts a human approved are ever published." : "Unavailable until X credentials are configured and verified in Settings."} disabled={!xReady && !f.autoPublish} checked={f.autoPublish} onChange={(v) => setF({ ...f, autoPublish: v })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Minimum minutes between posts"><input {...num("minPostIntervalMin")} min={5} /></Field>
          <Field label="Maximum posts per 24 hours"><input {...num("maxPostsPerDay")} min={0} /></Field>
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={busy}>Save configuration</Button>
        <FormMessage msg={msg} />
      </div>
    </form>
  );
}

export function ReindexForm() {
  const [h, setH] = useState("");
  const { busy, msg, submit } = useSubmit();
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); submit("/api/agent/jobs", "POST", { type: "reindex_block", height: Number(h) }, "Queued"); }}>
      <Field label="Re-index a block"><input value={h} onChange={(e) => setH(e.target.value)} inputMode="numeric" pattern="\d+" required placeholder="height" className="field h-9 w-36 text-sm tnum" /></Field>
      <Button disabled={busy || !h}>Queue</Button>
      <FormMessage msg={msg} />
    </form>
  );
}

export function PostEditor({ id, text, status, canPublish }: { id: string; text: string; status: string; canPublish: boolean }) {
  const [edit, setEdit] = useState(false);
  const [t, setT] = useState(text);
  const { busy, msg, submit } = useSubmit();
  const len = t.replace(/https?:\/\/\S+/g, "x".repeat(23)).length;
  const act = (action: string, extra: object = {}, ok = "Done") => submit(`/api/posts/${id}`, "POST", { action, ...extra }, ok);
  return (
    <div>
      {edit ? (
        <div>
          <textarea value={t} onChange={(e) => setT(e.target.value)} rows={4} className="field w-full py-2 text-[14px]" />
          <div className={`mt-1 text-right text-xs ${len > 280 ? "text-rust" : "text-stone"}`}>{len}/280</div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink">{text}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {edit ? (
          <>
            <Button size="sm" variant="primary" disabled={busy || len > 280} onClick={async () => (await act("edit", { text: t }, "Saved for review")) && setEdit(false)}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => { setEdit(false); setT(text); }}>Cancel</Button>
          </>
        ) : (
          <>
            {status === "PENDING_REVIEW" && <Button size="sm" variant="primary" disabled={busy} onClick={() => act("approve", {}, "Approved")}>Approve</Button>}
            {status === "APPROVED" && canPublish && <Button size="sm" variant="bronze" disabled={busy} onClick={() => confirm("Publish this post to X now?") && act("publish", {}, "Published")}>Publish now</Button>}
            {status === "FAILED" && <Button size="sm" disabled={busy} onClick={() => act("requeue", {}, "Re-queued")}>Retry</Button>}
            {["PENDING_REVIEW", "APPROVED", "FAILED"].includes(status) && (
              <>
                <Button size="sm" variant="ghost" onClick={() => setEdit(true)}>Edit</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => act("reject", {}, "Rejected")}>Reject</Button>
              </>
            )}
          </>
        )}
        <FormMessage msg={msg} />
      </div>
    </div>
  );
}
