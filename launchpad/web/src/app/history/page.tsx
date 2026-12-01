"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { parseAbiItem } from "viem";
import { PageHeader, Card, CardHeader, Empty, Skeleton, Mono, Notice } from "@/components/ui";
import { RequireDeployment } from "@/components/gates";
import { JobRow } from "@/components/job-row";
import { publicClient } from "@/lib/client";
import { config, txUrl } from "@/lib/config";
import { hype, short } from "@/lib/format";
import { useVault } from "@/lib/providers";

const LAUNCH = parseAbiItem(
  "event LaunchCreated(uint256 indexed launchId, address indexed token, address indexed identity, address pair, address pool, uint256 nullifier, uint256 bondAmount, uint256 liquidityNative, uint256 liquidityTokens, uint256 devAllocation, uint64 unlockAt)",
);
const RELEASED = parseAbiItem("event BondReleased(uint256 indexed launchId, address payout, uint256 bondAmount, uint256 lpShares)");
const SLASHED = parseAbiItem("event BondSlashed(uint256 indexed launchId, uint256 bondToHolders, uint256 nativeReturned, uint256 tokensBurned)");

interface Row {
  kind: "Launch" | "Release" | "Slash";
  launchId: bigint;
  block: bigint;
  tx: `0x${string}`;
  detail: string;
}

export default function HistoryPage() {
  const v = useVault();
  const q = useQuery({
    queryKey: ["history"],
    enabled: !!config.deployment,
    queryFn: async () => {
      const d = config.deployment!;
      const latest = await publicClient.getBlockNumber();
      const rows: Row[] = [];
      for (let s = BigInt(d.startBlock); s <= latest; s += 50_000n) {
        const e = s + 49_999n > latest ? latest : s + 49_999n;
        const [a, b, c] = await Promise.all([
          publicClient.getLogs({ address: d.launchpad, event: LAUNCH, fromBlock: s, toBlock: e }),
          publicClient.getLogs({ address: d.launchpad, event: RELEASED, fromBlock: s, toBlock: e }),
          publicClient.getLogs({ address: d.launchpad, event: SLASHED, fromBlock: s, toBlock: e }),
        ]);
        a.forEach((l) => rows.push({ kind: "Launch", launchId: l.args.launchId!, block: l.blockNumber!, tx: l.transactionHash!, detail: `bond ${hype(l.args.bondAmount!, 2)} · liquidity ${hype(l.args.liquidityNative!, 2)}` }));
        b.forEach((l) => rows.push({ kind: "Release", launchId: l.args.launchId!, block: l.blockNumber!, tx: l.transactionHash!, detail: `${hype(l.args.bondAmount!, 2)} returned` }));
        c.forEach((l) => rows.push({ kind: "Slash", launchId: l.args.launchId!, block: l.blockNumber!, tx: l.transactionHash!, detail: `${hype(l.args.bondToHolders!, 2)} to holders` }));
      }
      return rows.sort((x, y) => (x.block > y.block ? -1 : 1));
    },
  });
  return (
    <>
      <PageHeader eyebrow="Deployment history" title="History" description="Protocol-wide launch, release and slash events read from Elysium, plus the relay jobs tracked in your local vault." />
      <RequireDeployment>
        <div className="space-y-6">
          {v.status === "unlocked" && v.data?.jobs.length ? (
            <Card>
              <CardHeader title="Your relay jobs" subtitle="Only visible to you, from your vault." />
              <div className="space-y-2">{v.data.jobs.map((j) => <JobRow key={j.id} j={j} relayerUrl={v.data?.prefs.relayerUrl} />)}</div>
            </Card>
          ) : v.status === "locked" ? (
            <Notice>Unlock your vault in Privacy settings to see your own relay jobs.</Notice>
          ) : null}
          <Card pad={false}>
            <div className="p-5 pb-0 sm:p-6 sm:pb-0"><CardHeader title="Protocol events" /></div>
            {q.isLoading ? <div className="p-6"><Skeleton className="h-32" /></div> : q.data?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[13px]">
                  <thead className="text-[12px] text-fg-faint">
                    <tr className="border-b border-line"><th className="px-6 py-2.5 font-normal">Event</th><th className="py-2.5 font-normal">Launch</th><th className="py-2.5 font-normal">Detail</th><th className="py-2.5 font-normal">Block</th><th className="px-6 py-2.5 font-normal text-right">Transaction</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {q.data.map((r) => (
                      <tr key={r.tx + r.kind} className="hover:bg-white/[0.015]">
                        <td className="px-6 py-3"><span className={r.kind === "Slash" ? "text-bad" : r.kind === "Release" ? "text-ok" : "text-fg"}>{r.kind}</span></td>
                        <td className="py-3"><Link href={`/launches/${r.launchId}`} className="text-violet-300 hover:text-violet-200">#{r.launchId.toString()}</Link></td>
                        <td className="py-3 text-fg-muted">{r.detail}</td>
                        <td className="py-3 tabular-nums text-fg-muted">{r.block.toString()}</td>
                        <td className="px-6 py-3 text-right">{txUrl(r.tx) ? <a className="font-mono text-[12px] text-violet-300" href={txUrl(r.tx)!} target="_blank" rel="noreferrer noopener">{short(r.tx, 6)} ↗</a> : <Mono className="text-fg-muted">{short(r.tx, 6)}</Mono>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className="p-6"><Empty title="No events yet" /></div>}
          </Card>
        </div>
      </RequireDeployment>
    </>
  );
}
