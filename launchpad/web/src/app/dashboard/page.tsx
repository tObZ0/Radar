"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { launchpadAbi } from "@nocturne/sdk";
import { PageHeader, Card, CardHeader, Stat, Empty, ButtonLink, Mono, Badge, Skeleton } from "@/components/ui";
import { RequireDeployment, RequireVault } from "@/components/gates";
import { JobRow } from "@/components/job-row";
import { statusBadge } from "@/components/launch-card";
import { useVault } from "@/lib/providers";
import { identityAccount } from "@/lib/identity";
import { useIdentityLaunches } from "@/lib/launches";
import { publicClient } from "@/lib/client";
import { config } from "@/lib/config";
import { hype, relative } from "@/lib/format";
import { readiness, useNoteStatus } from "@/lib/notes";
import type { StoredNote } from "@/lib/vault";

export default function DashboardPage() {
  return (
    <>
      <PageHeader eyebrow="Private deployment dashboard" title="Your launches" description="Everything here comes from your local vault and public chain data. Nothing about you is fetched from a server." action={<ButtonLink href="/create">New launch</ButtonLink>} />
      <RequireDeployment>
        <RequireVault purpose="The dashboard reads your launch identity and notes from the vault.">
          <Inner />
        </RequireVault>
      </RequireDeployment>
    </>
  );
}

function Inner() {
  const v = useVault();
  const id = identityAccount(v.data);
  const launches = useIdentityLaunches(id?.address ?? null);
  const nonce = useQuery({
    queryKey: ["nonce", id?.address],
    enabled: !!id,
    queryFn: () => publicClient.readContract({ address: config.deployment!.launchpad, abi: launchpadAbi, functionName: "identityNonce", args: [id!.address] }) as Promise<bigint>,
  });
  const notes = v.data?.notes ?? [];
  const active = launches.data?.filter((l) => l.status === 1) ?? [];
  const bonded = active.reduce((a, l) => a + l.bondAmount, 0n);
  return (
    <div className="space-y-6">
      <Card>
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Stat label="Launch identity" value={id ? <Mono className="text-[15px] text-violet-300">{id.address.slice(0, 8)}…</Mono> : "None"} sub={id ? `${nonce.data?.toString() ?? "…"} signed actions` : <Link className="text-violet-300" href="/create">create one</Link>} />
          <Stat label="Launches" value={launches.data?.length ?? "—"} sub={`${active.length} locked`} />
          <Stat label="Bonds locked" value={hype(bonded, 2)} />
          <Stat label="Notes" value={notes.length} sub={`${notes.filter((n) => !n.spentInLaunch).length} unspent`} />
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Launches by this identity" />
          {launches.isLoading ? <Skeleton className="h-24" /> : launches.data?.length ? (
            <div className="divide-y divide-line">
              {launches.data.map((l) => (
                <Link key={l.id.toString()} href={`/launches/${l.id}`} className="flex items-center justify-between gap-4 py-3 hover:opacity-90">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-fg">{l.name} <span className="text-fg-faint">${l.symbol}</span></div>
                    <div className="text-[12px] text-fg-faint">Bond {hype(l.bondAmount, 2)} · {l.status === 1 ? `unlocks ${relative(l.unlockAt)}` : `launched ${relative(l.createdAt)}`}</div>
                  </div>
                  {statusBadge(l)}
                </Link>
              ))}
            </div>
          ) : (
            <Empty title="No launches yet" action={<ButtonLink href="/create" variant="secondary">Create a launch</ButtonLink>} />
          )}
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Relay jobs" subtitle="Tracked by job id only." />
            {v.data?.jobs.length ? <div className="space-y-2">{v.data.jobs.slice(0, 6).map((j) => <JobRow key={j.id} j={j} relayerUrl={v.data?.prefs.relayerUrl} />)}</div> : <p className="text-[13px] text-fg-faint">No relay jobs yet.</p>}
          </Card>
          <Card>
            <CardHeader title="Notes" action={<Link href="/fund" className="text-[12.5px] text-violet-300">Manage →</Link>} />
            {notes.length ? <div className="space-y-2">{notes.slice(0, 5).map((n) => <NoteLine key={n.commitment} n={n} />)}</div> : <p className="text-[13px] text-fg-faint">No notes.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function NoteLine({ n }: { n: StoredNote }) {
  const st = useNoteStatus(n);
  const v = useVault();
  const r = readiness(st.data, v.data?.prefs.minDepositAgeHours ?? 24);
  return (
    <div className="flex items-center justify-between text-[13px]">
      <span className="tabular-nums text-fg">{hype(BigInt(n.denomination), 2)}</span>
      {st.data?.spent ? <Badge>Spent</Badge> : !st.data?.deposited ? <Badge tone="warn">Not deposited</Badge> : r.ready ? <Badge tone="ok" dot>Ready</Badge> : <Badge tone="violet">Mixing</Badge>}
    </div>
  );
}
