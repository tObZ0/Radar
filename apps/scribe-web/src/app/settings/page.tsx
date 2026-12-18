import type { Metadata } from "next";
import { pageAdmin } from "@/lib/server/auth";
import { aiSettings } from "@/lib/server/providers";
import { integrations } from "@/lib/server/integrations";
import { agentStatus } from "@/lib/server/queries";
import { prisma } from "@/lib/server/db";
import { Page, PageHeader, Section, Panel, Tag, Mono, TextLink, Notice, KV } from "@/components/ui";
import { AiSettingsForm, TestButton, LogoutButton } from "@/components/client/settings-forms";
import { PauseControl } from "@/components/client/agent-controls";
import { fmtBtc, timeAgo, fmtDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const admin = await pageAdmin();
  const [ai, ints, st, policy, wallets, audit] = await Promise.all([
    aiSettings(),
    integrations(),
    agentStatus(),
    prisma.treasuryPolicy.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }),
    prisma.treasuryWallet.count(),
    admin ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 25 }) : Promise.resolve([]),
  ]);
  const testable = new Set(["chain", "indexer", "llm", "x", "signer"]);

  return (
    <Page>
      <PageHeader
        eyebrow="Settings"
        title="Configuration"
        lede="Secrets live only in the server environment and are never shown or stored in the database. This page shows whether each integration is configured, lets operators test it with a real request, and holds the non-secret preferences."
        actions={admin ? <div className="flex items-center gap-3 text-sm text-stone">Signed in as <span className="text-ink">{admin.username}</span><LogoutButton /></div> : <TextLink href="/login?next=/settings">Sign in to change settings</TextLink>}
      />

      <Section eyebrow="Integrations" title="Data, model, publishing and signing">
        <ul className="divide-y divide-rule rounded-2xl border border-rule bg-raised shadow-soft">
          {ints.map((i) => (
            <li key={i.key} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{i.name}</span>
                  {i.configured ? <Tag tone="moss">configured</Tag> : <Tag tone="muted">not configured</Tag>}
                  {i.lastTest && <Tag tone={i.lastTest.ok ? "moss" : "rust"} title={fmtDateTime(i.lastTest.at)}>{i.lastTest.ok ? "test passed" : "test failed"} · {timeAgo(i.lastTest.at)}</Tag>}
                </div>
                <p className="mt-1 text-sm text-ink-2">{i.detail}</p>
                {i.lastTest && !i.lastTest.ok && <p className="mt-1 text-xs text-rust">{i.lastTest.message}</p>}
                <p className="mt-1.5 text-xs text-stone">Environment: {i.envVars.map((v, n) => <span key={v}>{n ? ", " : ""}<Mono>{v}</Mono></span>)}</p>
              </div>
              {admin && testable.has(i.key) && <TestButton target={i.key} disabled={!i.configured && i.key !== "chain"} />}
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section eyebrow="AI" title="Model">
          {admin ? (
            <Panel><AiSettingsForm s={ai} /></Panel>
          ) : (
            <KV rows={[["Model", <Mono key="m">{ai.model}</Mono>], ["Effort", ai.effort], ["Chat", ai.chatEnabled ? (ai.chatRequiresAdmin ? "operators only" : "public") : "disabled"]]} />
          )}
          <p className="mt-3 text-xs leading-relaxed text-stone">Scribe uses Anthropic's Claude through the official SDK, with read-only tools only. The model has no access to keys, the signing service or any write endpoint. If the selected model declines a request, the API falls back to another model automatically.</p>
        </Section>
        <Section eyebrow="Agent" title="Agent and monitoring">
          <KV
            rows={[
              ["State", st.state],
              ["Block follow interval", `${st.blockPollMs / 1000}s`],
              ["Observation threshold", `score ≥ ${st.observationMinScore}`],
              ["Post threshold", `score ≥ ${st.postMinScore}`],
              ["Auto-publish to X", st.autoPublish ? "on" : "off"],
              ["Post frequency", `≥ ${st.minPostIntervalMin} min apart, ≤ ${st.maxPostsPerDay} per day`],
            ]}
          />
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {admin && <PauseControl paused={st.paused} />}
            <TextLink href="/agent#events">Detector thresholds, intervals and publishing →</TextLink>
          </div>
        </Section>
      </div>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section eyebrow="Wallet" title="Treasury wallet">
          <KV rows={[["Tracked wallets", wallets], ["Signing service", ints.find((i) => i.key === "signer")?.configured ? "configured" : "not configured"]]} />
          <div className="mt-3"><TextLink href="/treasury">Manage wallets →</TextLink></div>
        </Section>
        <Section eyebrow="Treasury" title="Treasury policy">
          <KV rows={[["Emergency pause", policy.emergencyPaused ? "ON" : "off"], ["Max per transaction", fmtBtc(Number(policy.maxPerTxSats))], ["Daily limit", fmtBtc(Number(policy.dailyLimitSats))], ["Minimum reserve", fmtBtc(Number(policy.minReserveSats))]]} />
          <div className="mt-3"><TextLink href="/treasury">Edit policy →</TextLink></div>
        </Section>
      </div>

      {admin && (
        <Section eyebrow="Audit" title="Recent operator actions">
          {audit.length === 0 ? (
            <Notice title="No actions recorded yet" />
          ) : (
            <ul className="divide-y divide-rule text-sm">
              {audit.map((a) => (
                <li key={a.id.toString()} className="flex flex-wrap justify-between gap-3 py-2">
                  <span><Mono>{a.action}</Mono> <span className="text-stone">by {a.actor}{a.target ? ` · ${a.target}` : ""}</span></span>
                  <span className="text-xs text-stone">{fmtDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </Page>
  );
}
