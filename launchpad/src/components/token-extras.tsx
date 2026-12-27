"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { TokenDetail, TokenSummary } from "@/lib/types";
import { useActions } from "./actions";
import { api, errorText, useAccountCtx, useToast } from "./providers";

export function useWatchlist() {
  const { signedIn, address } = useAccountCtx();
  return useQuery({ queryKey: ["watchlist", address], enabled: signedIn, queryFn: () => api<{ items: TokenSummary[] }>("/api/watchlist") });
}
export function WatchButton({ token }: { token: string }) {
  const { signedIn, ensureSession } = useAccountCtx();
  const { refresh } = useActions();
  const toast = useToast();
  const list = useWatchlist();
  const [busy, setBusy] = useState(false);
  const saved = signedIn && !!list.data?.items.some((t) => t.address === token);
  return (
    <button className="btn btn-quiet btn-small" aria-pressed={saved} disabled={busy} onClick={async () => {
      setBusy(true);
      try { await ensureSession(); await api("/api/watchlist", { json: { token, saved: !saved } }); await refresh(); toast(saved ? "Removed from your watchlist." : "Saved to your watchlist.", "good"); }
      catch (e) { toast(errorText(e), "bad"); } finally { setBusy(false); }
    }}>
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3 1.500h8v11l-4-3-4 3z" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.500" /></svg>{saved ? "Saved" : "Save"}
    </button>
  );
}

export function AlertForm({ t }: { t: TokenDetail }) {
  const { ensureSession } = useAccountCtx();
  const { refresh } = useActions();
  const toast = useToast();
  const [type, setType] = useState<"progress" | "graduation" | "price_up" | "price_down">(t.graduated ? "price_up" : "progress");
  const [n, setN] = useState(t.graduated ? "20" : "90");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="card p-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      try { await ensureSession(); await api("/api/alerts", { json: { token: t.address, type, threshold: type === "graduation" ? 0 : Number(n) } }); await refresh(); toast(`Alert set for ${t.symbol}.`, "good"); }
      catch (x) { setError(errorText(x)); } finally { setBusy(false); }
    }}>
      <h2 className="text-[14px] mb-3">Set an alert</h2>
      <div className="flex gap-2">
        <label className="flex-1 min-w-0"><span className="sr-only">Alert when</span>
          <select className="field" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            {!t.graduated && <><option value="progress">Sale progress reaches</option><option value="graduation">It graduates</option></>}
            <option value="price_up">Price rises by</option><option value="price_down">Price falls by</option>
          </select></label>
        {type !== "graduation" && <label className="relative w-24 shrink-0"><span className="sr-only">Percent</span><input className="field pr-7" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} /><span className="absolute right-3 top-2.5 text-soft">%</span></label>}
      </div>
      {error && <p role="alert" className="text-rust text-[13px] mt-2">{error}</p>}
      <button className="btn btn-quiet w-full mt-3" disabled={busy}>{busy ? "Saving" : "Set alert"}</button>
    </form>
  );
}
export function UpdateForm({ token }: { token: string }) {
  const { ensureSession } = useAccountCtx();
  const { refresh } = useActions();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(null);
      try { await ensureSession(); await api("/api/updates", { json: { token, body: text } }); setText(""); await refresh(); toast("Update posted.", "good"); }
      catch (x) { setError(errorText(x)); } finally { setBusy(false); }
    }}>
      <label><span className="font-medium text-[13px]">Post an update to holders</span><textarea className="field mt-1" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="What changed since the last update?" /></label>
      {error && <p role="alert" className="text-rust text-[13px]">{error}</p>}
      <div className="flex items-center justify-between mt-2"><span className="text-soft text-[13px]">{text.length} of 500</span><button className="btn btn-primary btn-small" disabled={busy || text.trim().length < 3}>{busy ? "Posting" : "Post update"}</button></div>
    </form>
  );
}
