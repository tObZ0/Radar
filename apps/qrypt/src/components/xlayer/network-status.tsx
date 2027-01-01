"use client";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Chain } from "viem";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { ALGORITHM_IDS } from "@/lib/pqc/algorithms";
import { cn } from "@/lib/utils";
import { xlayerMainnet, xlayerTestnet } from "@/lib/xlayer/chains";
import { probeNetwork, readClient, type NetworkStatus as Status, type PrecompileStatus } from "@/lib/xlayer/precompile";

const label: Record<PrecompileStatus, string> = {
  active: "Responding correctly",
  inactive: "Not active",
  misbehaving: "Wrong answer",
  unreachable: "No answer",
};

function NetworkCard({ chain, status, children }: { chain: Chain; status: Status | null; children?: React.ReactNode }) {
  const wrongChain = status?.reachable && status.chainId !== chain.id;
  return (
    <Panel>
      <h3 className="font-semibold">{chain.name}</h3>
      <dl className="mt-3 divide-y divide-border text-sm" aria-busy={!status}>
        <Row k="RPC" v={!status ? "Checking…" : status.reachable ? "Connected" : "Unreachable"} tone={status ? (status.reachable ? "ok" : "bad") : undefined} />
        <Row k="Chain ID" v={status?.chainId !== undefined ? `${status.chainId}${wrongChain ? `, expected ${chain.id}` : ""}` : "–"} tone={wrongChain ? "bad" : undefined} />
        <Row k="Latest block" v={status?.blockNumber?.toLocaleString("en") ?? "–"} />
        {ALGORITHM_IDS.map((id) => {
          const s = status?.precompiles?.[id];
          return <Row key={id} k={id} v={s ? label[s] : "–"} tone={s ? (s === "active" ? "ok" : "bad") : undefined} />;
        })}
      </dl>
      {children}
    </Panel>
  );
}

function Row({ k, v, tone }: { k: string; v: string; tone?: "ok" | "bad" }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted">{k}</dt>
      <dd className={cn("text-right", tone === "ok" && "text-ice", tone === "bad" && "text-danger")}>{v}</dd>
    </div>
  );
}

/** Live probe. Nothing shown here is cached or hard-coded. */
export function NetworkStatus() {
  const [testnet, setTestnet] = useState<Status | null>(null);
  const [mainnet, setMainnet] = useState<Status | null>(null);
  const probe = useCallback(() => {
    void probeNetwork(readClient(xlayerTestnet), xlayerTestnet).then(setTestnet);
    void probeNetwork(readClient(xlayerMainnet), xlayerMainnet).then(setMainnet);
  }, []);
  useEffect(probe, [probe]);

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Live network status</h2>
          <p className="mt-1 max-w-[62ch] text-sm leading-6 text-muted">Your browser just sent each network a known-good signature and an altered copy. “Responding correctly” means it accepted the first and rejected the second.</p>
        </div>
        <Button variant="secondary" size="sm" disabled={!testnet || !mainnet} onClick={() => { setTestnet(null); setMainnet(null); probe(); }}><RefreshCw aria-hidden="true" />Check again</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <NetworkCard chain={xlayerTestnet} status={testnet}>
          <p className="mt-4 text-[13px] leading-5 text-muted">QRYPT verifies here. OKX announced post-quantum verification for testnet on 14 December 2026.</p>
        </NetworkCard>
        <NetworkCard chain={xlayerMainnet} status={mainnet}>
          <p className="mt-4 text-[13px] leading-5 text-warn">Unverified, so QRYPT does not use it. OKX’s announcement says testnet only. A correct response above shows what the network does today, not that it is supported.</p>
        </NetworkCard>
      </div>
    </section>
  );
}
