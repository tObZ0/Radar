"use client";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Mail, UserRound } from "lucide-react";
import { api, ApiError } from "@/lib/client/api";
import type { SignInRequestResult, WorkspaceInfo } from "@/lib/client/types";
import { Badge, Button, ErrorNote, Input, Panel, PanelHeader } from "@/components/ui/primitives";

const OUTCOME: Record<string, string> = {
  linked: "Signed in. This workspace is now linked to your email.",
  switched: "Signed in. This browser now uses the workspace that belongs to your email.",
  already: "You were already signed in with this email.",
  created: "Signed in. A new workspace was created for your email.",
  TOKEN_USED: "That sign-in link has already been used. Request a new one.",
  TOKEN_EXPIRED: "That sign-in link has expired. Request a new one.",
  TOKEN_INVALID: "That sign-in link is not valid.",
};

/** Optional email sign-in: recover this workspace (watchlist, alerts, searches, plan) on any device. */
export function AccountPanel({ ws }: { ws: WorkspaceInfo }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState<SignInRequestResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  // Outcome of a direct GET /api/auth/verify link, passed back as ?auth=.
  useEffect(() => {
    const url = new URL(window.location.href);
    const a = url.searchParams.get("auth");
    if (!a) return;
    setNotice({ text: OUTCOME[a] ?? "Sign-in did not complete.", ok: !a.startsWith("TOKEN_") });
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setRequested(await api<SignInRequestResult>("/api/auth/request", { method: "POST", json: { email } }));
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, "NETWORK", "Request failed"));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/logout", { method: "POST" });
      setRequested(null);
      setNotice({ text: "Signed out. This browser now has a new, empty anonymous workspace; your account's workspace is unchanged.", ok: true });
      await qc.invalidateQueries();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, "NETWORK", "Request failed"));
    } finally {
      setBusy(false);
    }
  };

  const account = ws.account;
  return (
    <Panel id="account">
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            <UserRound className="size-3.5 text-muted" /> Account
          </span>
        }
        subtitle="Optional. Sign in with a one-time email link to recover this workspace on any device."
        right={account ? <Badge tone="up">Signed in</Badge> : <Badge>Anonymous</Badge>}
      />
      <div className="space-y-3 p-4 text-xs">
        {notice ? (
          <p role="status" className={notice.ok ? "rounded-md border border-up/25 bg-up-soft px-3 py-2 text-up" : "rounded-md border border-warn/25 bg-warn-soft px-3 py-2 text-warn"}>
            {notice.text}
          </p>
        ) : null}
        {account ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="label-caps">Signed in as</div>
                <div className="mt-1 truncate font-mono text-[13px] text-fg" data-testid="account-email">
                  {account.email}
                </div>
                {account.verifiedAt ? <div className="mt-0.5 text-[11px] text-muted">Verified {new Date(account.verifiedAt).toLocaleDateString()}</div> : null}
              </div>
              <Button size="sm" variant="outline" onClick={signOut} disabled={busy}>
                <LogOut /> Sign out
              </Button>
            </div>
            <p className="text-muted">Your watchlist, alerts, recent searches and plan belong to this account. Sign in with the same email on another device to open them there. Signing out only affects this browser.</p>
          </>
        ) : !ws.auth.enabled ? (
          <p className="rounded-md border border-line bg-panel-2 px-3 py-2 text-muted">Email sign-in is disabled on this instance. This workspace exists only in this browser&apos;s cookie.</p>
        ) : (
          <>
            <p className="text-fg-2">
              This workspace lives in a browser cookie; clearing cookies loses it. Link an email to keep your watchlist, alerts, recent searches and plan. No password, and never a wallet signature or key.
            </p>
            <form onSubmit={request} className="flex flex-wrap items-center gap-2">
              <label htmlFor="account-email" className="sr-only">
                Email address
              </label>
              <Input id="account-email" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="max-w-xs" />
              <Button type="submit" size="md" variant="primary" disabled={busy || !email}>
                <Mail /> Send sign-in link
              </Button>
            </form>
            {ws.auth.delivery === "log" && !requested ? <p className="text-muted">Email delivery is not configured on this instance: links are written to the server log instead of being emailed.</p> : null}
            {requested ? (
              <div role="status" className={requested.sent ? "rounded-md border border-line bg-panel-2 px-3 py-2 text-fg-2" : "rounded-md border border-warn/25 bg-warn-soft px-3 py-2 text-warn"}>
                {requested.sent ? requested.message : <>No email was sent: delivery is not configured. Check the server log for the sign-in link (it works once and expires in {ws.auth.ttlMin} minutes).</>}
                {requested.devLink ? (
                  <a href={requested.devLink} className="mt-1.5 block font-mono text-[11px] text-accent underline-offset-2 hover:underline">
                    Open sign-in link (test mode)
                  </a>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        <ErrorNote error={error} />
      </div>
    </Panel>
  );
}
