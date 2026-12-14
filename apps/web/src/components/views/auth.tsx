"use client";
import Link from "next/link";
import { Wordmark } from "../brand";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/client";
import { Button, Field, Input } from "../ui";

export function AuthView({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = sp.get("next");
  const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4">
      <div className="rune-pattern fade-edges pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative w-full max-w-sm">
        <Link href="/" className="mb-8 flex justify-center" aria-label="Runecast home">
          <Wordmark size="lg" />
        </Link>
        <form
          className="card space-y-4 p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            setBusy(true);
            try {
              await api(`/api/auth/${mode}`, { method: "POST", body: mode === "login" ? { email, password } : { email, password, displayName: displayName || undefined } });
              await qc.invalidateQueries({ queryKey: ["me"] });
              router.push(dest);
              router.refresh();
            } catch (e) {
              setErr(e instanceof ApiError ? e.message : "Something went wrong");
            } finally {
              setBusy(false);
            }
          }}
        >
          <h1 className="text-base font-semibold">{mode === "login" ? "Sign in" : "Create an account"}</h1>
          {mode === "register" && <Field label="Display name (optional)"><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} autoComplete="nickname" /></Field>}
          <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
          <Field label="Password" hint={mode === "register" ? "At least 10 characters." : undefined}>
            <Input type="password" required minLength={mode === "register" ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </Field>
          {err && <p role="alert" className="text-xs text-down">{err}</p>}
          <Button variant="primary" className="w-full" loading={busy}>{mode === "login" ? "Sign in" : "Create account"}</Button>
          <p className="text-center text-xs text-muted">
            {mode === "login" ? <>No account? <Link className="text-accent" href="/register">Create one</Link></> : <>Have an account? <Link className="text-accent" href="/login">Sign in</Link></>}
          </p>
        </form>
        <p className="mt-4 text-center text-[11px] leading-relaxed text-faint">Your account stores watchlists, alerts and notes. Runecast never asks for wallet private keys or seed phrases.</p>
      </div>
    </div>
  );
}
