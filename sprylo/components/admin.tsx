"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { AdminAction, AdminToken } from "@/lib/server/repo";
import { api } from "./api";
import { ChatNote } from "./chat";
import { Avatar } from "./sprite";

export function AdminLogin() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/admin/login", { body: { password: String(new FormData(e.currentTarget).get("password")) } });
      router.refresh();
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <form onSubmit={submit} className="mx-auto flex max-w-sm flex-col gap-4 px-6 py-24">
      <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-body">Admin password<input type="password" name="password" autoComplete="current-password" required maxLength={200} className="field text-base! text-ink" /></label>
      {error && <ChatNote tone="error">{error}</ChatNote>}
      <button type="submit" className="btn btn-dark py-3">Sign in</button>
    </form>
  );
}

export function AdminTokens({ tokens }: { tokens: AdminToken[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (id: string, action: AdminAction) => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/admin", { body: { id, action } });
      router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const signOut = async () => { await api("/api/admin/login", { method: "DELETE" }).catch(() => {}); router.refresh(); };
  const reported = tokens.filter((t) => t.reports.length).length;
  return (
    <div className="mx-auto max-w-[960px] px-4 pt-10 sm:px-8">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-[34px] font-semibold tracking-tight">Admin</h1><p className="mt-1 text-body">{reported ? `${reported} reported ${reported === 1 ? "token" : "tokens"} to review.` : "No open reports."}</p></div>
        <button type="button" onClick={signOut} className="btn btn-light px-4 py-2 text-sm">Sign out</button>
      </div>
      {error && <div className="mt-4"><ChatNote tone="error">{error}</ChatNote></div>}
      <ul className="mt-6 flex flex-col gap-3">
        {tokens.map((t) => (
          <li key={t.id} aria-label={t.name} className={`card flex flex-col gap-3 p-4 ${t.reports.length ? "border-amber-400!" : ""}`}>
            <div className="flex flex-wrap items-center gap-3">
              <Avatar sprite={t.sprite} className="size-12 rounded-xl" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-semibold">{t.hidden ? t.name : <Link href={`/token/${t.slug}`} className="hover:underline">{t.name}</Link>} <span className="font-mono text-[13px] font-normal text-muted">${t.ticker}</span></p>
                <p className="text-[13px] text-muted">{[t.isExample ? "Example" : "Launched token", t.featured && "Featured", t.hidden && "Hidden"].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.reports.length > 0 && <button type="button" disabled={busy} onClick={() => act(t.id, "dismiss")} className="btn btn-light px-3 py-1.5 text-[13px]">Dismiss reports</button>}
                {!t.featured && !t.hidden && <button type="button" disabled={busy} onClick={() => act(t.id, "feature")} className="btn btn-light px-3 py-1.5 text-[13px]">Feature</button>}
                <button type="button" disabled={busy} onClick={() => act(t.id, t.hidden ? "show" : "hide")} className={`btn px-3 py-1.5 text-[13px] ${t.hidden ? "btn-light" : "btn-dark"}`}>{t.hidden ? "Show again" : "Hide"}</button>
              </div>
            </div>
            <p className="text-sm leading-5 text-body [overflow-wrap:anywhere]">{t.story}</p>
            <p className="font-mono text-xs text-muted [overflow-wrap:anywhere]">{t.address}</p>
            {t.reports.map((r, i) => <p key={i} className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] leading-5 text-amber-900 [overflow-wrap:anywhere]"><strong className="font-semibold">{r.reason}</strong>{r.details && `: ${r.details}`} ({new Date(r.createdAt).toISOString().slice(0, 10)})</p>)}
          </li>
        ))}
      </ul>
    </div>
  );
}
