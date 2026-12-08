"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2, Search } from "lucide-react";
import { api, ApiError, useApi } from "@/lib/client/api";
import { guardInput } from "@/lib/client/input";
import type { NetworkInfo } from "@/lib/client/types";
import { Button, Select } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { walletHref } from "./bits";

type Detected = { slug: string; name: string; status: "active" | "inactive" | "unknown"; nonce?: number; error?: string };

/** Wallet search: validates locally, resolves ENS, detects active networks, then starts an investigation. */
export function WalletSearch({ compact, autoFocus, defaultNetwork = "auto", className }: { compact?: boolean; autoFocus?: boolean; defaultNetwork?: string; className?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: networks } = useApi<NetworkInfo[]>(["networks"], "/api/networks", { staleTime: 300_000 });
  const [q, setQ] = useState("");
  const [net, setNet] = useState(defaultNetwork);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ address: string; ens?: string; nets: Detected[] } | null>(null);

  useEffect(() => setError(null), [q, net]);

  async function start(network: string, query: string) {
    setBusy(true);
    try {
      const r = await api<{ address: string; network: string; analysisId: string | null; status: string }>("/api/analyze", { method: "POST", json: { query, network } });
      void qc.invalidateQueries({ queryKey: ["workspace"] });
      setChoices(null);
      setQ("");
      router.push(walletHref(r.network, r.address));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not start the analysis.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const g = guardInput(q);
    if (!g.ok) return setError(g.message);
    if (net !== "auto") return start(net, g.value);
    setBusy(true);
    try {
      const r = await api<{ resolved: { ok: boolean; address?: string; ens?: string; message?: string }; networks: Detected[] }>(`/api/resolve?q=${encodeURIComponent(g.value)}&detect=1`);
      if (!r.resolved.ok) return setError(r.resolved.message ?? "Invalid input");
      const active = r.networks.filter((n) => n.status === "active");
      if (active.length === 1) return start(active[0]!.slug, r.resolved.address!);
      if (!r.networks.length) return setError("No live network is configured. Choose the Demo network, or add provider keys (see Settings).");
      setChoices({ address: r.resolved.address!, ens: r.resolved.ens, nets: r.networks });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Lookup failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={className}>
      <form onSubmit={submit} className={cn("flex items-center gap-1.5 rounded-md border border-line bg-panel-2 pl-2.5 focus-within:border-accent/60", compact ? "h-8" : "h-10")}>
        <Search className="size-3.5 shrink-0 text-faint" />
        <input
          aria-label="Wallet address or ENS name"
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder={compact ? "Search wallet or ENS…" : "Wallet address (0x…) or ENS name"}
          className="mono h-full min-w-0 flex-1 bg-transparent text-[13px] text-fg placeholder:font-sans placeholder:text-faint focus:outline-none focus-visible:outline-none"
        />
        <Select aria-label="Network" value={net} onChange={(e) => setNet(e.target.value)} className={cn("border-0 border-l border-line bg-transparent rounded-none", compact ? "h-full w-[118px] text-xs" : "h-full w-[150px]")}>
          <option value="auto">Auto-detect</option>
          {(networks ?? []).map((n) => (
            <option key={n.slug} value={n.slug} disabled={n.status === "unconfigured"}>
              {n.name}
              {n.status === "unconfigured" ? " (no provider)" : ""}
            </option>
          ))}
        </Select>
        {!compact ? (
          <Button type="submit" variant="primary" disabled={busy} className="mr-1 h-8">
            {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />} Analyze
          </Button>
        ) : (
          <button type="submit" aria-label="Analyze" className="mr-1 grid size-6 place-items-center rounded text-muted hover:bg-hover hover:text-fg [&_svg]:size-3.5">
            {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          </button>
        )}
      </form>
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-down">
          {error}
        </p>
      ) : null}
      {choices ? (
        <div className="mt-2 rounded-md border border-line bg-elevated p-2 text-xs">
          <p className="px-1 pb-1.5 text-muted">
            {choices.ens ? <span className="text-fg-2">{choices.ens} → </span> : null}
            <span className="mono">{choices.address}</span>. Choose a network:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {choices.nets.map((n) => (
              <Button key={n.slug} size="sm" variant={n.status === "active" ? "secondary" : "outline"} onClick={() => start(n.slug, choices.address)} disabled={busy}>
                {n.name}
                <span className={cn("text-[10px]", n.status === "active" ? "text-up" : n.status === "unknown" ? "text-warn" : "text-faint")}>
                  {n.status === "active" ? `${n.nonce ?? 0} sent tx` : n.status === "unknown" ? "unreachable" : "no activity"}
                </span>
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
