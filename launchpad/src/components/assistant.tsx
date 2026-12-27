"use client";
import { useEffect, useState } from "react";
import { KIND_LABEL } from "@/lib/brand";
import type { Suggestion } from "@/lib/types";
import { LIMITS } from "@/lib/validation";
import { api, errorText, useAccountCtx, useConfig } from "./providers";
import { Notice } from "./ui";

type Msg = { role: "user" | "assistant"; content: string };
export function Assistant({ draft, onApply }: { draft: Partial<Suggestion>; onApply: (s: Suggestion) => void }) {
  const cfg = useConfig();
  const { ensureSession } = useAccountCtx();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [last, setLast] = useState<{ suggestion: Suggestion; source: string } | null>(null);
  const [applied, setApplied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The home page sends visitors here with a first sentence about their project.
  useEffect(() => { const idea = new URLSearchParams(location.search).get("idea"); if (idea) { setText(idea.slice(0, LIMITS.aiMessage)); document.getElementById("assistant-panel")?.scrollIntoView({ block: "center" }); } }, []);
  const off = !cfg.aiEnabled && cfg.mode !== "demo";
  const send = async () => {
    const content = text.trim();
    if (!content) return;
    setBusy(true); setError(null);
    try {
      await ensureSession();
      // Older turns are dropped from long chats; the draft itself carries the current state.
      const next: Msg[] = [...msgs, { role: "user" as const, content }].slice(-15);
      while (next[0].role !== "user") next.shift();
      const base = last && !applied ? last.suggestion : draft.name ? draft : last?.suggestion ?? null;
      const r = await api<{ reply: string; suggestion: Suggestion; source: string }>("/api/ai/assist", { json: { messages: next, draft: base } });
      setMsgs([...next, { role: "assistant", content: r.reply }]); setLast(r); setApplied(false); setText("");
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const s = last?.suggestion;
  return (
    <section className="card p-4" aria-labelledby="assistant" data-testid="assistant">
      <h2 id="assistant" className="text-[15px]">Launch assistant</h2>
      <p className="text-soft text-[13px] mt-1">Describe your project in plain words. You get a draft to edit before anything is signed.</p>
      {off ? <div className="mt-4"><Notice>The assistant is not set up on this server. Fill in the form yourself.</Notice></div> : (
        <>
          {!cfg.aiEnabled && <div className="mt-3"><Notice tone="warn">No AI key is set, so replies come from a simple keyword-based example, not an AI model.</Notice></div>}
          {msgs.length > 0 && <ul className="grid gap-2 mt-4 max-h-72 overflow-y-auto" aria-live="polite">{msgs.map((m, i) => <li key={i} className={`rounded-[9px] px-3 py-2 text-[13px] whitespace-pre-wrap break-words max-w-[90%] ${m.role === "user" ? "bg-accent-tint justify-self-end" : "bg-sunken justify-self-start"}`}>{m.content}</li>)}</ul>}
          {s && (
            <div className="mt-4 border border-line rounded-[9px] p-4" data-testid="suggestion">
              <div className="flex flex-wrap items-baseline gap-x-3"><span className="font-medium text-[14px]">{s.name}</span><span className="text-soft">{s.symbol}</span></div>
              <p className="text-[13px] mt-1 break-words">{s.description}</p>
              <dl className="text-[13px] mt-3 grid gap-2">
                <div><dt className="font-medium inline">Name. </dt><dd className="inline text-soft">{s.reasons.naming}</dd></div>
                <div><dt className="font-medium inline">{KIND_LABEL[s.launchType]}, priced in {s.quote}. </dt><dd className="inline text-soft">{s.reasons.launchType}</dd></div>
                <div><dt className="font-medium inline">{s.launchType === "taxed" ? `Tax ${s.buyTaxPct}% buy, ${s.sellTaxPct}% sell. ` : s.launchType === "fair" ? `${s.walletLimitShares ? `Limit ${s.walletLimitShares} shares per wallet` : "No wallet limit"}. ` : "No tax. "}</dt><dd className="inline text-soft">{s.reasons.tax}</dd></div>
              </dl>
              <button className="btn btn-primary btn-small mt-4" onClick={() => { onApply(s); setApplied(true); }} disabled={applied}>{applied ? "Applied to the form" : "Apply to the form"}</button>
            </div>
          )}
          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <label><span className="font-medium text-[13px]">{s ? "Ask for a change" : "Your project"}</span>
              <textarea className="field mt-1" rows={s ? 2 : 4} maxLength={LIMITS.aiMessage} value={text} onChange={(e) => setText(e.target.value)} placeholder={s ? "Lower the sell tax to 2% and shorten the description" : "We fit shared batteries in small fishing ports so boats can charge overnight. We want holders to share in trading tax."} /></label>
            {error && <p role="alert" className="text-rust text-[13px] mt-1">{error}</p>}
            <button className="btn btn-quiet mt-2 w-full sm:w-auto" disabled={busy || text.trim().length < 3}>{busy ? "Thinking" : s ? "Update draft" : "Suggest a launch"}</button>
          </form>
        </>
      )}
    </section>
  );
}
