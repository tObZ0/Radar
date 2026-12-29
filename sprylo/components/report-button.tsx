"use client";
import { useRef, useState, type FormEvent } from "react";
import { REPORT_REASONS } from "@/lib/config";
import { api } from "./api";
import { ChatNote } from "./chat";
import { Icon } from "./icons";

export function ReportButton({ slug, name }: { slug: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("sending");
    setError(null);
    try {
      await api(`/api/tokens/${slug}/report`, { body: { reason: form.get("reason"), details: form.get("details") } });
      setState("sent");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="inline-flex items-center gap-2 self-start px-1 py-1 text-sm font-medium text-muted hover:text-ink hover:underline"><Icon name="flag" size={15} /> Report this token</button>
      <dialog ref={dialog} aria-labelledby="report-title" onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="w-[min(420px,calc(100vw-32px))] rounded-[26px] border border-line bg-white p-0 text-ink shadow-card backdrop:bg-ink/40">
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="report-title" className="text-lg font-semibold">Report {name}</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rounded-lg p-1.5 hover:bg-mist"><Icon name="close" /></button>
          </div>
          {state === "sent" ? <p role="status" className="leading-6 text-body">Thank you. Sprylo will review this token.</p> : (
            <form onSubmit={send} className="flex flex-col gap-4">
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-sm text-body">What is wrong with it?</legend>
                {REPORT_REASONS.map((r) => <label key={r} className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-[15px] hover:bg-mist"><input type="radio" name="reason" value={r} required className="size-4 accent-ink" />{r}</label>)}
              </fieldset>
              <label className="flex flex-col gap-1.5 text-sm text-body">Anything else? (optional)<textarea name="details" maxLength={500} className="field min-h-20" /></label>
              {error && <ChatNote tone="error">{error}</ChatNote>}
              <button type="submit" disabled={state === "sending"} className="btn btn-dark py-3">{state === "sending" ? "Sending…" : "Send report"}</button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
