"use client";

import { networks, type ShadeNetwork } from "@/config";
import { useProtocolStatus } from "@/hooks/use-protocol-status";
import type { ContractStatus } from "@/lib/protocol-status";

const label: Record<ContractStatus["status"], string> = {
  verified: "Verified",
  missing: "No code at address",
  mismatch: "Bytecode mismatch",
  unconfigured: "Not configured",
  error: "Unavailable",
};

function Row({ name, address, status }: { name: string; address?: string; status?: ContractStatus }) {
  const ok = status?.status === "verified";
  return (
    <div className="flex items-center justify-between gap-6 border-t border-line py-3 text-sm">
      <div>
        <div className="text-bone">{name}</div>
        <div className="font-mono text-xs text-mist">{address ?? "—"}</div>
      </div>
      <div className={ok ? "text-ok" : status ? "text-warn" : "text-mist"}>{status ? label[status.status] : "Checking…"}</div>
    </div>
  );
}

function NetworkCard({ network }: { network: ShadeNetwork }) {
  const { data, error, isLoading } = useProtocolStatus(network);
  return (
    <section className="rounded-2xl border border-line bg-ink p-6">
      <header className="mb-4 flex items-baseline justify-between">
        <h2 className="font-display text-2xl">{network.chain.name}</h2>
        <span className="font-mono text-xs text-mist">
          chain {network.chain.id}
          {data?.headBlock !== undefined ? ` · block ${data.headBlock.toString()}` : ""}
        </span>
      </header>
      {isLoading && <p className="text-sm text-mist">Contacting RPC…</p>}
      {error && <p className="text-sm text-bad">{String(error)}</p>}
      {data && !data.rpcOk && <p className="text-sm text-bad">{data.rpcError}</p>}
      <Row name="ERC-5564 Announcer" address={network.announcer?.address} status={data?.announcer} />
      <Row name="ERC-6538 Registry" address={network.registry?.address} status={data?.registry} />
    </section>
  );
}

export function ProtocolPanel() {
  return (
    <div className="grid gap-4">
      {networks.map((n) => (
        <NetworkCard key={n.key} network={n} />
      ))}
    </div>
  );
}
