"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut, Plug } from "lucide-react";
import { Button } from "../button";
import { api } from "./api";
import { useSubmit, FormMessage, Field, Toggle } from "./forms";

const MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"];

export function AiSettingsForm({ s }: { s: { model: string; effort: string; chatEnabled: boolean; chatRequiresAdmin: boolean } }) {
  const [f, setF] = useState(s);
  const { busy, msg, submit } = useSubmit();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit("/api/settings", "PATCH", { ai: f }); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Model" hint="Used for chat and for writing observations.">
          <select value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} className="field h-9 text-sm">
            {[...new Set([f.model, ...MODELS])].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Effort" hint="Higher effort reads more carefully and costs more.">
          <select value={f.effort} onChange={(e) => setF({ ...f, effort: e.target.value })} className="field h-9 text-sm">
            {["low", "medium", "high", "xhigh", "max"].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
      </div>
      <Toggle label="Public chat enabled" checked={f.chatEnabled} onChange={(v) => setF({ ...f, chatEnabled: v })} />
      <Toggle label="Only signed-in operators may chat" hint="Use this to control model spend on a public deployment." checked={f.chatRequiresAdmin} onChange={(v) => setF({ ...f, chatRequiresAdmin: v })} />
      <div className="flex items-center gap-3"><Button variant="primary" disabled={busy}>Save</Button><FormMessage msg={msg} /></div>
    </form>
  );
}

export function TestButton({ target, disabled }: { target: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        size="sm"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          try {
            setRes(await api<{ ok: boolean; message: string }>("/api/settings/test", { body: { target } }));
          } catch (e) {
            setRes({ ok: false, message: e instanceof Error ? e.message : "failed" });
          } finally {
            setBusy(false);
            router.refresh();
          }
        }}
      >
        <Plug /> {busy ? "Testing…" : "Test"}
      </Button>
      {res && <span className={`max-w-xs text-right text-xs ${res.ok ? "text-moss" : "text-rust"}`}>{res.message}</span>}
    </span>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return (
    <Button variant="ghost" onClick={async () => { await api("/api/auth/logout", { body: {} }); router.push("/"); router.refresh(); }}>
      <LogOut /> Sign out
    </Button>
  );
}

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await api("/api/auth/login", { body: { username: u, password: p } });
          router.push(next.startsWith("/") && !next.startsWith("//") ? next : "/");
          router.refresh();
        } catch (e) {
          setErr(e instanceof Error ? e.message : "Sign-in failed");
          setBusy(false);
        }
      }}
    >
      <Field label="Username"><input autoComplete="username" required value={u} onChange={(e) => setU(e.target.value)} className="field h-10 text-sm" /></Field>
      <Field label="Password"><input type="password" autoComplete="current-password" required value={p} onChange={(e) => setP(e.target.value)} className="field h-10 text-sm" /></Field>
      {err && <p className="text-sm text-rust" role="alert">{err}</p>}
      <Button variant="primary" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}
