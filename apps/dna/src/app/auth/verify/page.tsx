"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LogIn } from "lucide-react";
import { api, ApiError, useApi } from "@/lib/client/api";
import type { SignInResult, WorkspaceInfo } from "@/lib/client/types";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ErrorNote, Panel, PanelHeader, Skeleton } from "@/components/ui/primitives";

/**
 * Landing page of an emailed sign-in link. The token is only consumed when the
 * user confirms, so link scanners that prefetch URLs cannot burn it.
 */
function Verify() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const [token] = useState(() => params.get("token") ?? "");
  const { data: ws } = useApi<WorkspaceInfo>(["workspace"], "/api/workspace");
  const [merge, setMerge] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState<SignInResult | null>(null);

  // Keep the token out of the address bar and history once read.
  useEffect(() => {
    if (params.get("token")) window.history.replaceState(null, "", "/auth/verify");
  }, [params]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<SignInResult>("/api/auth/verify", { method: "POST", json: { token, merge } });
      setDone(r);
      await qc.invalidateQueries();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, "NETWORK", "Request failed"));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const m = done.merged;
    return (
      <Panel>
        <PanelHeader title="Signed in" subtitle={done.email} />
        <div className="space-y-2 p-4 text-xs text-fg-2">
          <p role="status">
            {done.outcome === "linked" && "This workspace is now linked to your email. Sign in with the same address on any device to open it."}
            {done.outcome === "switched" && "This browser now uses the workspace that belongs to your email."}
            {done.outcome === "already" && "You were already signed in with this email."}
            {done.outcome === "created" && "A new workspace was created for your email."}
          </p>
          {m ? (
            <p className="text-muted" data-testid="merge-summary">
              Merged {m.watchesMoved} watched wallet{m.watchesMoved === 1 ? "" : "s"} and {m.searchesMoved} recent search{m.searchesMoved === 1 ? "" : "es"} from this browser
              {m.watchesSkippedDuplicate ? `; ${m.watchesSkippedDuplicate} already watched` : ""}
              {m.watchesSkippedLimit ? `; ${m.watchesSkippedLimit} over the plan's watchlist limit were not moved` : ""}.
            </p>
          ) : null}
          {done.discarded ? <p className="text-muted">This browser&apos;s previous anonymous data was discarded, as requested.</p> : null}
          <Button asChild size="sm" variant="secondary" className="mt-1">
            <Link href="/settings#account">Continue to Settings</Link>
          </Button>
        </div>
      </Panel>
    );
  }

  if (!token) return <ErrorNote error={{ message: "This page needs the sign-in link from your email.", code: "TOKEN_MISSING" }} />;
  if (!ws) return <Skeleton className="h-40" />;
  return (
    <Panel>
      <PanelHeader title="Confirm sign-in" subtitle="Finish signing in to Wallet DNA in this browser." />
      <div className="space-y-3 p-4 text-xs text-fg-2">
        {ws.account ? (
          <p>
            This browser is currently signed in as <span className="font-mono text-fg">{ws.account.email}</span>. Continuing signs it in with the address this link was sent to (if different); the current account is not changed.
          </p>
        ) : (
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" checked={merge} onChange={(e) => setMerge(e.target.checked)} />
            <span>
              If this email already has a workspace, merge this browser&apos;s watchlist and recent searches into it. Wallets already watched there are skipped. Unchecked, this browser&apos;s anonymous data is discarded.
            </span>
          </label>
        )}
        <Button variant="primary" onClick={confirm} disabled={busy}>
          <LogIn /> Sign in
        </Button>
        <ErrorNote error={error} />
      </div>
    </Panel>
  );
}

export default function VerifyPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title="Sign in" subtitle="Passwordless email sign-in. Wallet DNA never asks for wallet signatures, private keys or seed phrases." />
      <Suspense fallback={<Skeleton className="h-40" />}>
        <Verify />
      </Suspense>
    </div>
  );
}
