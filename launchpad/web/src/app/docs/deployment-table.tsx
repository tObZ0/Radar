"use client";
import { config } from "@/lib/config";
import { AddressLink, KV, Notice } from "@/components/ui";

export function DeploymentTable() {
  const d = config.deployment;
  if (!d) return <div className="mt-4"><Notice tone="violet">Contract addresses will be published here once Nocturne is deployed on Elysium mainnet.</Notice></div>;
  return (
    <div className="mt-5 rounded-xl border border-line bg-ink-850 px-4">
      <KV
        rows={[
          ["Chain", d.chainId.toString()],
          ["Launchpad", <AddressLink key="l" address={d.launchpad} />],
          ["Semaphore verifier", <AddressLink key="v" address={d.verifier} />],
          ["Launch deployer", <AddressLink key="d" address={d.deployer} />],
          ...d.pools.map((p, i) => [`Pool ${i + 1}`, <AddressLink key={p} address={p} />] as [string, React.ReactNode]),
        ]}
      />
    </div>
  );
}
