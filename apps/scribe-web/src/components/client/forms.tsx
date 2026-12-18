"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../button";
import { api } from "./api";
import { cn } from "@/lib/utils";

/** Generic JSON form: collects named inputs, coerces numbers/booleans, sends, refreshes. */
export function useSubmit() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (path: string, method: string, payload: unknown, okText = "Saved") => {
    setBusy(true);
    setMsg(null);
    try {
      await api(path, { method, body: payload });
      setMsg({ ok: true, text: okText });
      router.refresh();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Failed" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, submit, setMsg };
}

export function FormMessage({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <span className={cn("text-sm", msg.ok ? "text-moss" : "text-rust")} role="status">{msg.text}</span>;
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[13px] text-ink-2">{label}</span>
      {children}
      {hint && <span className="text-xs leading-relaxed text-stone">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, disabled, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; hint?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <div>
        <div className="text-[13px] text-ink-2">{label}</div>
        {hint && <div className="text-xs leading-relaxed text-stone">{hint}</div>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={cn("relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-40", checked ? "bg-bronze" : "bg-rule-strong")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-raised shadow-soft transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </button>
    </div>
  );
}

export { Button };
