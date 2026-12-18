import type { Metadata } from "next";
import type { PolicyResult } from "@scribe/core";
import { prisma } from "@/lib/server/db";
import { treasuryOverview, networkNow } from "@/lib/server/queries";
import { pageAdmin } from "@/lib/server/auth";
import { signerConfigured, signerHealth } from "@/lib/server/signer";
import { spentSince } from "@/lib/server/treasury";
import { Page, PageHeader, Section, Panel, KV, Tag, Empty, Mono, Notice, TextLink, Table, Stat, StatRow } from "@/components/ui";
import { BarList } from "@/components/bars";
import { Segmented } from "@/components/filters";
import { ActionButton } from "@/components/client/misc";
import { EmergencyPause, AddWallet, PolicyForm, ProposalForm, AddRevenueSource } from "@/components/client/treasury-forms";
import { fmtBtc, fmtInt, fmtRune, short, timeAgo, fmtDateTime, cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Treasury" };

type SP = Promise<Record<string, string | undefined>>;
const CATS = ["all", "INCOMING", "OUTGOING", "BUYBACK", "BURN", "ACQUISITION", "REWARD", "HASHRATE"];
const statusTone = { PENDING_APPROVAL: "amber", APPROVED: "bronze", EXECUTING: "bronze", EXECUTED: "moss", REJECTED: "muted", CANCELLED: "muted", FAILED: "rust" } as const;
type RuneBal = { status: "live"; source: string; items: { runeId: string; spacedName: string; amount: string; divisibility: number }[] } | { status: "unavailable"; reason: string } | null;

export default async function TreasuryPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const cat = CATS.includes(sp.cat ?? "") ? sp.cat! : "all";
  const admin = await pageAdmin();
  const [o, proposals, txs, revenue, signer, net, spent24, spent30] = await Promise.all([
    treasuryOverview(),
    prisma.treasuryProposal.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { approvals: true } }),
    prisma.treasuryTx.findMany({ where: cat === "all" ? {} : { category: cat }, orderBy: [{ time: { sort: "desc", nulls: "first" } }], take: 50, include: { wallet: { select: { label: true } } } }),
    prisma.revenueSource.findMany({ orderBy: { createdAt: "asc" } }),
    signerConfigured() ? signerHealth() : Promise.resolve(null),
    networkNow(),
    spentSince(new Date(Date.now() - 86400_000)),
    spentSince(new Date(Date.now() - 30 * 86400_000)),
  ]);
  const p = o.policy;
  const signerWallet = o.wallets.find((w) => w.signerManaged) ?? null;
  const byRole = ["TREASURY", "RESERVE", "OPERATIONS"].map((r) => ({ role: r, sats: o.wallets.filter((w) => w.role === r && w.balanceSats !== null).reduce((a, w) => a + Number(w.balanceSats), 0) }));
  const fee = net.fees.status === "live" ? Math.ceil(net.fees.value.halfHour) : null;
  const plain = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

  return (
    <Page>
      <PageHeader
        eyebrow="Treasury"
        title="Funds, policy and every decision on record"
        lede="Balances are read from the chain. Every treasury action is a public proposal, checked by the policy engine, approved by an operator, and executed only by a separate signing service that re-checks the policy itself. The AI never holds keys."
        actions={admin ? <EmergencyPause paused={p.emergencyPaused} /> : p.emergencyPaused ? <Tag tone="rust">Emergency pause in effect</Tag> : <Tag tone="moss">Policy active</Tag>}
      />
      {p.emergencyPaused && <div className="mb-10"><Notice tone="error" title="Emergency pause is in effect">No treasury transaction can be signed until an operator lifts it. The signing service checks this flag before every signature.</Notice></div>}

      <Section eyebrow="Balance" title="Holdings">
        {!o.configured ? (
          <Empty title="No treasury wallet configured">Scribe never shows a balance it did not read from the chain. {admin ? "Add a wallet below." : "An operator can add one."}</Empty>
        ) : (
          <>
            <StatRow className="lg:grid-cols-4">
              <Stat label="Total BTC" value={o.totalSats !== null ? fmtBtc(o.totalSats) : null} unavailable={o.totalSats === null ? "One or more wallets has not been synced yet" : null} sub={`${o.wallets.length} wallet${o.wallets.length > 1 ? "s" : ""}`} />
              <Stat label="Spendable by signer" value={signerWallet?.balanceSats != null ? fmtBtc(Number(signerWallet.balanceSats)) : "—"} sub={signerWallet ? `reserve floor ${fmtBtc(Number(p.minReserveSats))}` : "no signer wallet"} />
              <Stat label="Spent, 24 hours" value={fmtBtc(spent24)} sub={`limit ${fmtBtc(Number(p.dailyLimitSats))}`} />
              <Stat label="Spent, 30 days" value={fmtBtc(spent30)} sub={`limit ${fmtBtc(Number(p.monthlyLimitSats))}`} />
            </StatRow>
            <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_1fr]">
              <div>
                <div className="eyebrow mb-3">Reserve allocation by wallet role</div>
                <BarList items={byRole.filter((r) => r.sats > 0).map((r) => ({ label: r.role.toLowerCase(), value: r.sats, note: "sats" }))} />
                {byRole.every((r) => r.sats === 0) && <p className="text-sm text-stone">All wallets currently hold 0 BTC.</p>}
              </div>
              <div>
                <div className="eyebrow mb-3">Limits used</div>
                <Meter label="24 hours" used={spent24} limit={Number(p.dailyLimitSats)} />
                <Meter label="30 days" used={spent30} limit={Number(p.monthlyLimitSats)} />
              </div>
            </div>
          </>
        )}
      </Section>

      <Section eyebrow="Wallets" title="Addresses">
        {o.wallets.length > 0 && (
          <Table className="mb-6">
            <thead><tr><th>Wallet</th><th>Address</th><th className="text-right">Balance</th><th>Runes</th><th className="text-right">Synced</th>{admin && <th />}</tr></thead>
            <tbody>
              {o.wallets.map((w) => {
                const rb = w.runeBalances as RuneBal;
                return (
                  <tr key={w.id}>
                    <td>{w.label} <span className="ml-1 text-xs text-stone">{w.role.toLowerCase()}</span>{w.signerManaged && <Tag tone="bronze" className="ml-2">signer</Tag>}</td>
                    <td><TextLink href={`/network/address/${w.address}`}><Mono>{short(w.address, 8)}</Mono></TextLink></td>
                    <td className="tnum text-right">{w.balanceSats !== null ? fmtBtc(w.balanceSats.toString()) : <span className="text-stone">not synced</span>}</td>
                    <td className="text-xs">{!rb ? <span className="text-stone">—</span> : rb.status === "unavailable" ? <span className="text-stone" title={rb.reason}>unavailable (needs indexer)</span> : rb.items.length === 0 ? <span className="text-stone">none</span> : rb.items.slice(0, 3).map((r) => <div key={r.runeId}>{fmtRune(r.amount, r.divisibility)} {r.spacedName}</div>)}</td>
                    <td className="text-right text-xs text-stone">{w.balanceAt ? timeAgo(w.balanceAt) : "pending"}</td>
                    {admin && <td className="text-right"><ActionButton size="sm" variant="ghost" method="DELETE" path={`/api/treasury/wallets/${w.id}`} confirm={`Stop tracking ${w.label}? Its transaction history in Scribe is removed; nothing happens on-chain.`}>Remove</ActionButton></td>}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {admin && <Panel><AddWallet signerAddress={signer?.ok && signer.address ? signer.address : null} /></Panel>}
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-[1fr_1fr]">
        <Section eyebrow="Policy engine" title="Treasury policy">
          <KV
            rows={[
              ["Max per transaction", fmtBtc(Number(p.maxPerTxSats))],
              ["Daily / monthly limit", `${fmtBtc(Number(p.dailyLimitSats))} / ${fmtBtc(Number(p.monthlyLimitSats))}`],
              ["Minimum reserve", fmtBtc(Number(p.minReserveSats))],
              ["Approval required", `at ≥ ${fmtBtc(Number(p.approvalThresholdSats))}, for agent proposals, and for: ${p.alwaysApprove.map((a) => a.toLowerCase().replace("_", " ")).join(", ") || "—"}`],
              ["Approvals needed", p.requiredApprovals],
              ["Permitted actions", p.allowedActions.map((a) => a.toLowerCase().replace("_", " ")).join(", ") || "none"],
              ["Fee ceiling", `${p.maxFeeRate} sat/vB`],
              ["Destination allowlist", p.destinationAllowlist.length ? `${p.destinationAllowlist.length} address(es)` : "any valid address"],
              ["Last changed", p.updatedBy ? `${fmtDateTime(p.updatedAt)} by ${p.updatedBy}` : "defaults"],
            ]}
          />
        </Section>
        <Section eyebrow="Execution" title="Signing service">
          {!signer ? (
            <Notice title="Not configured">Without the signing service, proposals can be created and approved but never executed. See SIGNER_URL and SIGNER_SHARED_SECRET in the setup guide.</Notice>
          ) : !signer.ok ? (
            <Notice tone="error" title="Unreachable">{signer.error}</Notice>
          ) : (
            <KV
              rows={[
                ["Status", signer.enabled ? <Tag key="s" tone="moss">key loaded</Tag> : <Tag key="s" tone="amber">running without a key</Tag>],
                ["Address", signer.address ? <Mono key="a">{signer.address}</Mono> : "—"],
                ["Network", signer.network ?? "—"],
                ["Broadcast", signer.broadcast ? "On: signed transactions are broadcast" : "Off: dry run (signs but never broadcasts)"],
              ]}
            />
          )}
          <p className="mt-4 text-xs leading-relaxed text-stone">The signing service runs as its own process with the only copy of the key. It accepts HMAC-authenticated requests, reloads the proposal and its approvals from the database, re-evaluates the policy against a fresh on-chain balance, and claims the proposal atomically so it can never be executed twice.</p>
        </Section>
      </div>

      {admin && (
        <Section eyebrow="Operator" title="Change policy">
          <Panel><PolicyForm p={plain(p)} /></Panel>
        </Section>
      )}

      <Section eyebrow="Proposals" title="Treasury operations" id="proposals">
        {admin && <Panel className="mb-6"><div className="eyebrow mb-4">New proposal</div><ProposalForm suggestedFee={fee} /></Panel>}
        {proposals.length === 0 ? (
          <Empty title="No proposals yet">Buybacks, rune burns, ordinal purchases, holder rewards and hashrate rental all start as a proposal here.</Empty>
        ) : (
          <ul className="space-y-4">
            {proposals.map((pr) => {
              const r = pr.policyResult as PolicyResult | null;
              const sim = pr.simulation as { feeSats?: number; vsize?: number; error?: string; dryRun?: boolean; txid?: string | null; outputs?: { address: string | null; valueSats: number }[] } | null;
              const approvals = pr.approvals.filter((a) => a.decision === "APPROVE").length;
              return (
                <li key={pr.id}>
                  <Panel>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-stone">
                          <Tag tone={statusTone[pr.status]}>{pr.status.replace("_", " ").toLowerCase()}</Tag>
                          <span>{pr.action.replace("_", " ").toLowerCase()}</span>
                          <span>· by {pr.createdBy}</span>
                          <span>· {timeAgo(pr.createdAt)}</span>
                        </div>
                        <div className="serif text-xl">
                          {pr.action === "RUNE_BURN" ? `Burn ${(pr.params as { amount?: string }).amount ?? "?"} base units of ${(pr.params as { runeId?: string }).runeId ?? "?"}` : `${fmtBtc(pr.amountSats.toString())} → `}
                          {pr.destination && <Mono className="text-base">{short(pr.destination, 8)}</Mono>}
                        </div>
                        <p className="mt-1 max-w-2xl text-sm text-ink-2">{pr.rationale}</p>
                      </div>
                      <div className="text-right text-xs text-stone">
                        <div>{pr.feeRate} sat/vB</div>
                        <div>{approvals} approval{approvals === 1 ? "" : "s"} of {p.requiredApprovals}</div>
                      </div>
                    </div>
                    {r && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {r.checks.map((c) => (
                          <span key={c.rule} title={c.detail} className={cn("rounded-md border px-1.5 py-0.5 font-mono text-[11px]", c.ok ? "border-moss/25 text-moss" : "border-rust/30 text-rust")}>{c.ok ? "✓" : "✗"} {c.rule}</span>
                        ))}
                        {r.requiresApproval && <span className="rounded-md border border-amber/30 px-1.5 py-0.5 font-mono text-[11px] text-amber">approval required</span>}
                      </div>
                    )}
                    {sim && (
                      <div className="mt-3 rounded-xl bg-sunk/60 px-3 py-2 text-xs text-ink-2">
                        {sim.error ? <span className="text-rust">Simulation: {sim.error}</span> : <>Built transaction: {fmtInt(sim.vsize ?? 0)} vB, fee {fmtInt(sim.feeSats ?? 0)} sats{sim.outputs ? `, ${sim.outputs.length} outputs` : ""}{sim.dryRun ? ` · dry run signed ${sim.txid ? short(sim.txid, 6) : ""}, not broadcast` : ""}</>}
                      </div>
                    )}
                    {pr.executedTxid && <div className="mt-2 text-sm">Executed in <TextLink href={`/network/tx/${pr.executedTxid}`}><Mono>{short(pr.executedTxid, 10)}</Mono></TextLink></div>}
                    {pr.error && !pr.executedTxid && <div className="mt-2 text-xs text-rust">{pr.error}</div>}
                    {admin && (
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-rule pt-4">
                        {pr.status === "PENDING_APPROVAL" && (
                          <>
                            <ActionButton size="sm" variant="primary" path={`/api/treasury/proposals/${pr.id}`} body={{ action: "approve" }} confirm="Record your approval of this proposal?">Approve</ActionButton>
                            <ActionButton size="sm" variant="ghost" path={`/api/treasury/proposals/${pr.id}`} body={{ action: "reject" }}>Reject</ActionButton>
                          </>
                        )}
                        {["PENDING_APPROVAL", "APPROVED"].includes(pr.status) && <ActionButton size="sm" variant="ghost" path={`/api/treasury/proposals/${pr.id}`} body={{ action: "recheck" }}>Re-check policy</ActionButton>}
                        {["PENDING_APPROVAL", "APPROVED"].includes(pr.status) && signer?.ok && <ActionButton size="sm" path={`/api/treasury/proposals/${pr.id}`} body={{ action: "simulate" }}>Simulate</ActionButton>}
                        {pr.status === "APPROVED" && signer?.ok && signer.enabled && !p.emergencyPaused && (
                          <ActionButton size="sm" variant="bronze" path={`/api/treasury/proposals/${pr.id}`} body={{ action: "execute" }} confirm={signer.broadcast ? "Execute this proposal? The signing service will sign and BROADCAST an irreversible Bitcoin transaction." : "Execute as a dry run? The signing service will sign but not broadcast."}>
                            {signer.broadcast ? "Execute" : "Execute (dry run)"}
                          </ActionButton>
                        )}
                        {["PENDING_APPROVAL", "APPROVED", "FAILED"].includes(pr.status) && <ActionButton size="sm" variant="ghost" path={`/api/treasury/proposals/${pr.id}`} body={{ action: "cancel" }} confirm="Cancel this proposal?">Cancel</ActionButton>}
                      </div>
                    )}
                  </Panel>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section eyebrow="History" title="Transactions" id="history">
        <div className="mb-5"><Segmented base="/treasury" params={{ cat }} name="cat" value={cat} options={CATS.map((c) => ({ value: c, label: c === "all" ? "All" : c[0] + c.slice(1).toLowerCase() }))} /></div>
        {txs.length === 0 ? (
          <Empty title="No transactions recorded">Transactions appear after the agent syncs a configured wallet from the chain.</Empty>
        ) : (
          <Table>
            <thead><tr><th>When</th><th>Wallet</th><th>Category</th><th className="text-right">Amount</th><th>Transaction</th></tr></thead>
            <tbody>
              {txs.map((t) => (
                <tr key={t.id}>
                  <td className="text-ink-2">{t.time ? fmtDateTime(t.time) : <span className="text-amber">unconfirmed</span>}</td>
                  <td>{t.wallet.label}</td>
                  <td><Tag tone={t.direction === "IN" ? "moss" : "neutral"}>{t.category.toLowerCase()}</Tag></td>
                  <td className={cn("tnum text-right font-mono text-[12.5px]", t.direction === "IN" ? "text-moss" : "text-ink")}>{t.direction === "IN" ? "+" : t.direction === "OUT" ? "−" : ""}{fmtBtc(t.amountSats.toString())}</td>
                  <td><TextLink href={`/network/tx/${t.txid}`}><Mono>{short(t.txid, 8)}</Mono></TextLink></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>

      <Section eyebrow="Revenue" title="Revenue sources">
        <p className="mb-4 max-w-2xl text-sm leading-relaxed text-stone">Scribe does not assume revenue exists. No revenue integration is implemented, so every source listed here is marked not integrated and contributes nothing to balances or reports. Incoming funds appear only as on-chain transactions to a tracked wallet.</p>
        {revenue.length > 0 && (
          <ul className="mb-5 divide-y divide-rule">
            {revenue.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <span>{r.name} <span className="text-stone">· {r.kind}</span>{r.address && <Mono className="ml-2 text-stone">{short(r.address, 6)}</Mono>}</span>
                <span className="flex items-center gap-2"><Tag tone="muted">not integrated</Tag>{admin && <ActionButton size="sm" variant="ghost" method="DELETE" path={`/api/treasury/revenue?id=${r.id}`}>Remove</ActionButton>}</span>
              </li>
            ))}
          </ul>
        )}
        {admin && <Panel><AddRevenueSource /></Panel>}
      </Section>
    </Page>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className="mb-4">
      <div className="mb-1 flex justify-between text-sm"><span className="text-ink-2">{label}</span><span className="tnum font-mono text-[12px] text-stone">{fmtBtc(used)} of {fmtBtc(limit)}</span></div>
      <div className="h-[6px] rounded-full bg-sunk"><div className={cn("h-full rounded-full", pct > 85 ? "bg-rust/80" : "bg-bronze/80")} style={{ width: `${Math.max(pct, used > 0 ? 2 : 0)}%` }} /></div>
    </div>
  );
}
