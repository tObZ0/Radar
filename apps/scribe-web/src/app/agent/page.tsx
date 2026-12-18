import Link from "next/link";
import type { Metadata } from "next";
import { DEFAULT_DETECTOR_CONFIG, type EvidenceRef, type Fact } from "@scribe/core";
import { prisma } from "@/lib/server/db";
import { agentStatus } from "@/lib/server/queries";
import { pageAdmin } from "@/lib/server/auth";
import { xConfigured } from "@/lib/server/providers";
import { lastXVerification } from "@/lib/server/x";
import { Page, PageHeader, Section, Panel, KV, Tag, Empty, Mono, Notice, TextLink, Table } from "@/components/ui";
import { Evidence } from "@/components/evidence";
import { Segmented } from "@/components/filters";
import { AutoRefresh, ActionButton } from "@/components/client/misc";
import { PauseControl, AgentConfig, ReindexForm, PostEditor } from "@/components/client/agent-controls";
import { fmtInt, timeAgo, fmtDateTime, cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Autonomous agent" };

type SP = Promise<Record<string, string | undefined>>;
const STATUSES = ["active", "OBSERVED", "ROUTINE", "FAILED"] as const;

export default async function AgentPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const evStatus = (STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status! : "active";
  const admin = await pageAdmin();
  const [st, evCounts, jobCounts, postCounts, events, posts, jobs, logs, xv] = await Promise.all([
    agentStatus(),
    prisma.detectedEvent.groupBy({ by: ["status"], _count: true }),
    prisma.job.groupBy({ by: ["status"], _count: true }),
    prisma.post.groupBy({ by: ["status"], _count: true }),
    prisma.detectedEvent.findMany({ where: evStatus === "active" ? { status: { in: ["DETECTED", "ANALYZING"] } } : { status: evStatus as "OBSERVED" }, orderBy: { createdAt: "desc" }, take: 25 }),
    prisma.post.findMany({ where: { status: { in: ["PENDING_REVIEW", "APPROVED", "PUBLISHING", "FAILED", "PUBLISHED"] } }, orderBy: { createdAt: "desc" }, take: 20, include: { observation: { select: { title: true, evidence: true } } } }),
    prisma.job.findMany({ where: { status: { in: ["PENDING", "RUNNING", "FAILED"] } }, orderBy: { createdAt: "desc" }, take: 20 }),
    admin ? prisma.agentLog.findMany({ orderBy: { createdAt: "desc" }, take: 60 }) : Promise.resolve([]),
    lastXVerification(),
  ]);
  const count = (rows: { status: string; _count: number }[], s: string) => rows.find((r) => r.status === s)?._count ?? 0;
  const xReady = xConfigured() && !!xv?.ok;
  const lag = st.tipHeight && st.indexedHeight ? st.tipHeight - st.indexedHeight : null;

  return (
    <Page>
      <AutoRefresh ms={10_000} />
      <PageHeader
        eyebrow="Autonomous agent"
        title={st.state === "observing" ? "Observing" : st.state === "paused" ? "Paused" : "Offline"}
        lede={st.currentActivity ?? "No activity reported."}
        actions={admin ? <PauseControl paused={st.paused} /> : <TextLink href="/login?next=/agent">Sign in to control the agent</TextLink>}
      />
      {!st.online && (
        <div className="mb-10">
          <Notice tone="warn" title="No heartbeat from the background worker">
            {st.lastHeartbeat ? `Last heartbeat ${timeAgo(st.lastHeartbeat)}.` : "The worker has never reported in."} Start it with <Mono>pnpm scribe:worker</Mono>. Nothing below is being updated until it runs.
          </Notice>
        </div>
      )}
      {st.paused && st.pausedReason && <div className="mb-10"><Notice title="Paused">{st.pausedReason}. Block following, analysis and publishing are halted; treasury sync continues.</Notice></div>}

      <div className="grid gap-x-12 lg:grid-cols-[1fr_1.4fr]">
        <Section eyebrow="Worker" title="Status">
          <KV
            rows={[
              ["State", <span key="s" className="flex items-center gap-2"><span className={cn("size-2 rounded-full", st.state === "observing" ? "pulse bg-bronze" : st.state === "paused" ? "bg-amber" : "bg-stone-2")} />{st.state}</span>],
              ["Heartbeat", st.lastHeartbeat ? `${timeAgo(st.lastHeartbeat)}` : "never"],
              ["Worker", st.workerId ? <Mono key="w">{st.workerId}</Mono> : "—"],
              ["Started", fmtDateTime(st.workerStartedAt)],
              ["Indexed through", st.indexedHeight ? <TextLink key="i" href={`/network/block/${st.indexedHeight}`}>{fmtInt(st.indexedHeight)}</TextLink> : "—"],
              ["Chain tip (last seen)", st.tipHeight ? fmtInt(st.tipHeight) : "—"],
              ["Behind", lag === null ? "—" : lag <= 0 ? "caught up" : `${fmtInt(lag)} blocks`],
            ]}
          />
        </Section>
        <Section eyebrow="Pipeline" title="Detected → analysed → written">
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {(
              [
                ["Detected", count(evCounts, "DETECTED")],
                ["Analysing", count(evCounts, "ANALYZING")],
                ["Observed", count(evCounts, "OBSERVED")],
                ["Routine", count(evCounts, "ROUTINE")],
                ["Failed", count(evCounts, "FAILED")],
              ] as const
            ).map(([k, v]) => (
              <Panel key={k} className="p-4 sm:p-4">
                <div className="text-xs text-stone">{k}</div>
                <div className={cn("serif tnum text-2xl", k === "Failed" && v > 0 && "text-rust")}>{fmtInt(v)}</div>
              </Panel>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
            <div className="text-stone">Posts awaiting review <span className="tnum ml-1 text-ink">{count(postCounts, "PENDING_REVIEW")}</span></div>
            <div className="text-stone">Approved <span className="tnum ml-1 text-ink">{count(postCounts, "APPROVED")}</span></div>
            <div className="text-stone">Published <span className="tnum ml-1 text-ink">{count(postCounts, "PUBLISHED")}</span></div>
            <div className="text-stone">Jobs pending <span className="tnum ml-1 text-ink">{count(jobCounts, "PENDING")}</span></div>
            <div className="text-stone">Jobs running <span className="tnum ml-1 text-ink">{count(jobCounts, "RUNNING")}</span></div>
            <div className="text-stone">Jobs failed <span className={cn("tnum ml-1", count(jobCounts, "FAILED") ? "text-rust" : "text-ink")}>{count(jobCounts, "FAILED")}</span></div>
          </div>
        </Section>
      </div>

      <Section eyebrow="Events" title="What the detectors found" id="events">
        <div className="mb-5">
          <Segmented base="/agent" params={{ status: evStatus }} name="status" value={evStatus} options={[{ value: "active", label: "In progress" }, { value: "OBSERVED", label: "Observed" }, { value: "ROUTINE", label: "Routine" }, { value: "FAILED", label: "Failed" }]} />
        </div>
        {events.length === 0 ? (
          <Empty title={evStatus === "active" ? "Nothing being analysed right now" : "None"}>{evStatus === "ROUTINE" ? "Routine events are recorded but deliberately not written about." : undefined}</Empty>
        ) : (
          <ul className="space-y-3">
            {events.map((e) => (
              <li key={e.id} id={e.id}>
                <Panel className={cn(sp.event === e.id && "ring-1 ring-bronze/50")}>
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-stone">
                    <Tag tone={e.status === "FAILED" ? "rust" : e.status === "OBSERVED" ? "moss" : e.status === "ROUTINE" ? "muted" : "amber"}>{e.status.toLowerCase()}</Tag>
                    <span>{e.type.replace(/_/g, " ").toLowerCase()}</span>
                    <span>· score {e.score}</span>
                    {e.blockHeight && <Link href={`/network/block/${e.blockHeight}`} className="hover:text-ink">· block {fmtInt(e.blockHeight)}</Link>}
                    <span>· {timeAgo(e.createdAt)}</span>
                  </div>
                  <div className="text-[15px] text-ink">{e.headline}</div>
                  <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    {(e.facts as Fact[]).slice(0, 6).map((f, i) => (
                      <div key={i}><dt className="inline text-stone">{f.label}: </dt><dd className="tnum inline text-ink-2">{f.value}</dd></div>
                    ))}
                  </dl>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <Evidence items={e.evidence as EvidenceRef[]} max={5} />
                    {admin && e.status === "FAILED" && <ActionButton size="sm" path={`/api/agent/events/${e.id}`} body={{ action: "retry" }}>Retry analysis</ActionButton>}
                    {admin && e.status === "ROUTINE" && <ActionButton size="sm" variant="ghost" path={`/api/agent/events/${e.id}`} body={{ action: "promote" }}>Write it up anyway</ActionButton>}
                  </div>
                  {e.lastError && <div className="mt-2 text-xs text-rust">{e.lastError}</div>}
                </Panel>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section eyebrow="X" title="Posts" id="posts" actions={<Tag tone={xReady ? "moss" : "muted"}>{xReady ? `X verified · auto-publish ${st.autoPublish ? "on" : "off"}` : xConfigured() ? "X not verified" : "X not configured"}</Tag>}>
        {!xReady && <div className="mb-5"><Notice title="Publishing is inactive">Posts are drafted and queued for review, but nothing is published until X credentials are configured and verified in <TextLink href="/settings">Settings</TextLink>.</Notice></div>}
        {posts.length === 0 ? (
          <Empty title="No drafts yet">Scribe drafts a post when an observation scores at or above the post threshold.</Empty>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {posts.map((p) => (
              <li key={p.id}>
                <Panel className="h-full">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-stone">
                    <Tag tone={p.status === "PUBLISHED" ? "moss" : p.status === "FAILED" ? "rust" : p.status === "APPROVED" ? "bronze" : "amber"}>{p.status.replace("_", " ").toLowerCase()}</Tag>
                    <span>{timeAgo(p.createdAt)}</span>
                    {p.reviewedBy && <span>· reviewed by {p.reviewedBy}</span>}
                    {p.externalId && <a className="underline hover:text-ink" href={`https://x.com/i/web/status/${p.externalId}`} target="_blank" rel="noreferrer">view on X</a>}
                  </div>
                  {admin ? <PostEditor id={p.id} text={p.text} status={p.status} canPublish={xReady} /> : <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed">{p.text}</p>}
                  {p.lastError && <div className="mt-2 text-xs text-rust">{p.lastError}</div>}
                  {p.observation && <div className="mt-3"><Evidence items={p.observation.evidence as EvidenceRef[]} max={4} /></div>}
                </Panel>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section eyebrow="Background work" title="Jobs">
        {admin && <div className="mb-5"><ReindexForm /></div>}
        {jobs.length === 0 ? (
          <p className="text-sm text-stone">No pending, running or failed jobs.</p>
        ) : (
          <Table>
            <thead><tr><th>Type</th><th>Status</th><th>Attempts</th><th>Payload</th><th>Error</th>{admin && <th />}</tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td><Mono>{j.type}</Mono></td>
                  <td><Tag tone={j.status === "FAILED" ? "rust" : j.status === "RUNNING" ? "bronze" : "muted"}>{j.status.toLowerCase()}</Tag></td>
                  <td className="tnum">{j.attempts}/{j.maxAttempts}</td>
                  <td className="max-w-[260px] truncate"><Mono className="text-stone">{JSON.stringify(j.payload)}</Mono></td>
                  <td className="max-w-[280px] truncate text-xs text-rust" title={j.lastError ?? undefined}>{j.lastError ?? ""}</td>
                  {admin && <td className="text-right">{j.status === "FAILED" ? <ActionButton size="sm" variant="ghost" path={`/api/agent/jobs/${j.id}`} body={{ action: "retry" }}>Retry</ActionButton> : j.status === "PENDING" ? <ActionButton size="sm" variant="ghost" path={`/api/agent/jobs/${j.id}`} body={{ action: "cancel" }}>Cancel</ActionButton> : null}</td>}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>

      {admin ? (
        <>
          <Section eyebrow="Configuration" title="How Scribe works">
            <Panel>
              <AgentConfig cfg={{ ...st, detectorConfig: st.detectorConfig as Record<string, number> }} defaults={DEFAULT_DETECTOR_CONFIG as unknown as Record<string, number>} xReady={xReady} />
            </Panel>
          </Section>
          <Section eyebrow="Logs" title="Structured log">
            <div className="max-h-[480px] overflow-auto rounded-2xl border border-rule bg-raised">
              <table className="w-full text-[12.5px]">
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id.toString()} className="border-b border-rule align-top last:border-0">
                      <td className="whitespace-nowrap px-3 py-1.5 font-mono text-stone">{l.createdAt.toISOString().slice(5, 19).replace("T", " ")}</td>
                      <td className={cn("px-2 py-1.5 font-mono", l.level === "error" ? "text-rust" : l.level === "warn" ? "text-amber" : "text-stone")}>{l.level}</td>
                      <td className="px-2 py-1.5 font-mono text-ink-2">{l.component}</td>
                      <td className="px-3 py-1.5 text-ink">{l.message}{l.data ? <span className="ml-2 font-mono text-[11px] text-stone">{JSON.stringify(l.data).slice(0, 220)}</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      ) : (
        <Panel className="text-sm text-stone">Configuration and logs are visible to signed-in operators. <TextLink href="/login?next=/agent">Sign in</TextLink>.</Panel>
      )}
    </Page>
  );
}
