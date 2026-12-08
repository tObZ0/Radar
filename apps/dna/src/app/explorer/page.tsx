"use client";
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApi } from "@/lib/client/api";
import type { NetworkInfo, WorkspaceInfo } from "@/lib/client/types";
import { LABELS } from "@/lib/client/labels";
import { PageHeader } from "@/components/shell/page-header";
import { WalletSearch } from "@/components/dna/wallet-search";
import { DemoWallets } from "@/components/dna/demo-wallets";
import { AddressLink, NetworkTag } from "@/components/dna/bits";
import { WalletTable, type WalletRow } from "@/components/dna/wallet-table";
import { Button, Empty, Input, Panel, PanelHeader, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/utils";

export default function ExplorerPage() {
  const [network, setNetwork] = useState("");
  const [label, setLabel] = useState("");
  const [mode, setMode] = useState<"all" | "live" | "demo">("all");
  const [sort, setSort] = useState("updated");
  const [prefix, setPrefix] = useState("");
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ mode, sort, page: String(page) });
  if (network) qs.set("network", network);
  if (label) qs.set("label", label);
  if (/^0x[0-9a-fA-F]{2,40}$/.test(prefix)) qs.set("q", prefix);
  const q = useApi<{ rows: WalletRow[]; total: number; pageSize: number }>(["profiles", qs.toString()], `/api/profiles?${qs}`, { placeholderData: keepPreviousData });
  const { data: networks } = useApi<NetworkInfo[]>(["networks"], "/api/networks", { staleTime: 300_000 });
  const { data: ws } = useApi<WorkspaceInfo>(["workspace"], "/api/workspace");
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <PageHeader title="Wallet Explorer" subtitle="Investigate a new wallet, or browse every profile already analysed on this instance." />
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel className="p-4">
          <WalletSearch />
          <p className="mt-2 text-[11px] text-faint">Addresses are validated (including EIP-55 checksums) and ENS names resolved on Ethereum. Private keys and seed phrases are refused in the browser and never sent.</p>
          <div className="mt-4">
            <DemoWallets />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Your recent searches" right={ws?.recent.length ? <span className="text-[11px] text-faint">stored for this browser only</span> : null} />
          {ws?.recent.length ? (
            <ul className="divide-y divide-line">
              {ws.recent.slice(0, 6).map((r) => (
                <li key={r.network + r.address} className="flex items-center gap-3 px-4 py-2 text-xs">
                  <AddressLink network={r.network} address={r.address} label={r.query !== r.address ? r.query : null} />
                  <NetworkTag slug={r.network} />
                  <span className="ml-auto text-faint">{timeAgo(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-xs text-muted">No searches yet.</p>
          )}
        </Panel>
      </div>
      <Panel>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <Input placeholder="Address prefix 0x…" value={prefix} onChange={(e) => { setPrefix(e.target.value.trim()); setPage(1); }} className="mono w-[180px]" aria-label="Address prefix" />
          <Select aria-label="Network" value={network} onChange={(e) => { setNetwork(e.target.value); setPage(1); }}>
            <option value="">All networks</option>
            {(networks ?? []).map((n) => (
              <option key={n.slug} value={n.slug}>
                {n.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Label" value={label} onChange={(e) => { setLabel(e.target.value); setPage(1); }}>
            <option value="">Any label</option>
            {LABELS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </Select>
          <Segmented value={mode} onChange={(v) => { setMode(v); setPage(1); }} options={[{ value: "all", label: "All data" }, { value: "live", label: "Live" }, { value: "demo", label: "Demo" }]} />
          <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className="ml-auto">
            <option value="updated">Recently analysed</option>
            <option value="pnl">Realized PnL</option>
            <option value="winRate">Win rate</option>
            <option value="profitability">Profitability score</option>
            <option value="early">Early Entry score</option>
            <option value="consistency">Consistency score</option>
            <option value="activity">Activity score</option>
            <option value="txs">Transactions</option>
          </Select>
        </div>
        {q.isLoading ? (
          <Skeleton className="m-4 h-48" />
        ) : q.data?.rows.length ? (
          <WalletTable rows={q.data.rows} />
        ) : (
          <Empty title="No profiles match">Analyse a wallet to add it here.</Empty>
        )}
        {q.data && q.data.total > q.data.pageSize ? (
          <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2 text-xs text-muted">
            <Button size="icon" variant="ghost" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft />
            </Button>
            <span className="num">
              {page} / {pages}
            </span>
            <Button size="icon" variant="ghost" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              <ChevronRight />
            </Button>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
