import Link from "next/link";
import { ArrowRight, Blocks, Gem, Radio, ScrollText, Sparkles } from "lucide-react";
import type { EvidenceRef, Measured } from "@scribe/core";
import { dashboard, type FeedItem } from "@/lib/server/queries";
import { Page, Section, Panel, Stat, StatRow, Tag, DataBadge, Empty, Notice, TextLink, Mono } from "@/components/ui";
import { Evidence } from "@/components/evidence";
import { BarList } from "@/components/bars";
import { AutoRefresh, Reveal } from "@/components/client/misc";
import { GlobalSearch } from "@/components/client/search";
import { ChainRibbon, HashDrift, HeroHeadline } from "@/components/client/hero";
import { fmtInt, fmtBtc, fmtHashrate, timeAgo, cn, fmtCompact } from "@/lib/utils";

export const dynamic = "force-dynamic";

const val = <T,>(m: Measured<T>) => (m.status === "live" ? m.value : null);
const why = <T,>(m: Measured<T>) => (m.status === "unavailable" ? m.reason : null);

export default async function Dashboard() {
  const d = await dashboard();
  const tip = val(d.net.tip);
  const fees = val(d.net.fees);
  const mempool = val(d.net.mempool);
  const adj = val(d.net.adj);
  const hr = val(d.net.hashrate);
  const lag = tip !== null && d.agent.indexedHeight ? tip - d.agent.indexedHeight : null;
  const c = d.counts24;
  const observing = d.agent.state === "observing";

  return (
    <Page>
      <AutoRefresh ms={20_000} />
      {/* Hero: the night ledger. Identity, state, search and the live chain. */}
      <Reveal>
        <section className="hero-night relative isolate mb-14 overflow-hidden rounded-[28px] px-6 pb-8 pt-12 shadow-lift sm:px-10 sm:pb-10 sm:pt-14">
          <div className="hero-grid absolute inset-0 -z-10" aria-hidden />
          <HashDrift hash={d.latestBlock?.hash ?? null} />
          <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-end">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-night-rule bg-white/[0.04] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-night-dim">
                <span className={cn("size-1.5 rounded-full", observing ? "pulse bg-ember" : d.agent.state === "paused" ? "bg-amber" : "bg-night-dim")} />
                {observing ? "Scribe is observing" : d.agent.state === "paused" ? "Scribe is paused" : "Scribe's agent is offline"}
                {d.agent.indexedHeight ? <span className="tnum normal-case tracking-normal text-night-ink/80">· through {fmtInt(d.agent.indexedHeight)}</span> : null}
              </div>
              <HeroHeadline />
              <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed text-night-dim">
                A quiet witness to the chain. Scribe reads every block itself, decodes <span className="text-ember-2">Runes</span> and <span className="text-[#9cc0ff]">Ordinals</span> from raw transactions, and writes only when something is worth recording, with the evidence attached.
              </p>
              <div className="mt-7 max-w-xl">
                <GlobalSearch large placeholder="Search a block, txid, address, rune or inscription" />
                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-night-dim">
                  <span>{d.agent.currentActivity ?? (d.agent.online ? "Idle, waiting for the next block" : "No activity reported")}</span>
                  {d.agent.lastHeartbeat && <span>· heartbeat {timeAgo(d.agent.lastHeartbeat)}</span>}
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-night-dim">The chain, as Scribe saw it</span>
                <Link href="/network" className="text-xs text-night-dim transition-colors hover:text-night-ink">Network →</Link>
              </div>
              <ChainRibbon blocks={d.recentBlocks} mempoolTx={mempool?.count ?? null} fastestFee={fees?.fastest ?? null} />
              <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-2.5">
                <HeroChip label="Height" value={tip !== null ? fmtInt(tip) : "—"} accent="ember" />
                <HeroChip label="Next fee" value={fees ? `${fees.fastest} sat/vB` : "—"} />
                <HeroChip label="Runes 24h" value={fmtInt(c.runestones ?? 0)} accent="lapis" />
              </div>
            </div>
          </div>
        </section>
      </Reveal>

      {!d.agent.online && (
        <div className="mb-10">
          <Notice tone="warn" title="The background agent is not running">
            Pages still show live network data, but no new blocks are being indexed and no observations are being written. Start it with <Mono>pnpm scribe:worker</Mono>. See the <TextLink href="/agent">Agent</TextLink> page for its last known state.
          </Notice>
        </div>
      )}

      {/* Network strip */}
      <Section eyebrow="Network" title="The chain, right now" actions={<DataBadge status={d.net.tip.status} source={d.net.tip.status === "live" ? d.net.tip.source : undefined} reason={why(d.net.tip) ?? undefined} />}>
        <StatRow>
          <Stat label="Block height" value={tip !== null ? fmtInt(tip) : null} unavailable={why(d.net.tip)} sub={lag !== null ? (lag <= 1 ? "Scribe is caught up" : `Scribe ${fmtInt(lag)} blocks behind`) : "Not yet indexed"} />
          <Stat label="Next-block fee" value={fees ? <>{fees.fastest}<span className="ml-1 text-base text-stone">sat/vB</span></> : null} unavailable={why(d.net.fees)} sub={fees ? `1h ${fees.hour} · economy ${fees.economy}` : undefined} />
          <Stat label="Mempool" value={mempool ? fmtInt(mempool.count) : null} unavailable={why(d.net.mempool)} sub={mempool ? `${(mempool.vsize / 1e6).toFixed(1)} MvB waiting` : undefined} />
          <Stat label="Hashrate (est.)" value={hr ? fmtHashrate(hr.currentHashrate) : null} unavailable={why(d.net.hashrate)} sub={hr ? `difficulty ${fmtCompact(hr.currentDifficulty)}` : undefined} />
          <Stat label="Next retarget" value={adj ? `${adj.difficultyChange > 0 ? "+" : ""}${adj.difficultyChange.toFixed(2)}%` : null} unavailable={why(d.net.adj)} sub={adj ? `in ${fmtInt(adj.remainingBlocks)} blocks · estimate` : undefined} />
        </StatRow>
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-[1.5fr_1fr]">
        <div>
          {/* What Scribe is observing */}
          <Section eyebrow="Observations" title="What Scribe is observing" actions={<TextLink href="/agent">All activity</TextLink>}>
            {d.observations.length === 0 ? (
              <Empty title="Nothing worth recording yet">
                Scribe stays silent when nothing is meaningful. Observations appear here when the agent detects an unusual etching cluster, mint surge, large movement, fee spike or similar, verified against the chain.
              </Empty>
            ) : (
              <ol className="space-y-4">
                {d.observations.map((o, i) => (
                  <Reveal key={o.id} delay={i * 0.04}>
                    <Panel className="group">
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-stone">
                        <Tag tone="ember">{o.type.replace(/_/g, " ").toLowerCase()}</Tag>
                        {o.blockHeight && <Link href={`/network/block/${o.blockHeight}`} className="tnum hover:text-ink">block {fmtInt(o.blockHeight)}</Link>}
                        <span>· {timeAgo(o.createdAt)}</span>
                        <span className="ml-auto">{o.generatedBy === "template" ? "template" : "written by model, grounded"}</span>
                      </div>
                      <h3 className="serif text-[1.25rem] leading-snug text-ink">{o.title}</h3>
                      <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{o.body}</p>
                      {o.interpretation && <p className="mt-3 border-l-2 border-bronze/40 pl-3 text-[13.5px] italic leading-relaxed text-stone">Interpretation: {o.interpretation}</p>}
                      <div className="mt-4">
                        <Evidence items={o.evidence as EvidenceRef[]} />
                      </div>
                    </Panel>
                  </Reveal>
                ))}
              </ol>
            )}
          </Section>

          {/* Runes now */}
          <Section eyebrow="Runes" title="Rune activity" actions={<TextLink href="/runes">Rune intelligence</TextLink>}>
            {!d.runesNow.window ? (
              <Empty title="No blocks indexed yet">Rune activity appears once the agent has indexed its first blocks.</Empty>
            ) : (
              <>
                <p className="mb-4 text-sm text-stone">
                  Last {d.runesNow.window.blocksIndexed} indexed blocks ({fmtInt(d.runesNow.window.from)}–{fmtInt(d.runesNow.window.to)}): <span className="text-ink">{fmtInt(d.runesNow.totals?.etchings)}</span> etchings,{" "}
                  <span className="text-ink">{fmtInt(d.runesNow.totals?.mints)}</span> mints, <span className="text-ink">{fmtInt(d.runesNow.totals?.transfers)}</span> transfers, <span className="text-ink">{fmtInt(d.runesNow.totals?.burns)}</span> burn edicts.
                </p>
                {d.runesNow.runes.length ? (
                  <BarList items={d.runesNow.runes.map((r) => ({ label: <span className="font-medium">{r.rune.symbol ? `${r.rune.symbol} ` : ""}{r.rune.spacedName}</span>, value: r.mints + r.transfers, href: `/runes/${encodeURIComponent(r.rune.id)}`, note: `events · ${fmtInt(r.mints)} mints, ${fmtInt(r.transfers)} transfers` }))} />
                ) : (
                  <p className="text-sm text-stone">No rune mints or transfers in this window.</p>
                )}
              </>
            )}
          </Section>

          {/* Ordinals now */}
          <Section eyebrow="Ordinals" title="Inscription activity" actions={<TextLink href="/ordinals">Ordinals monitor</TextLink>}>
            {!d.inscriptionsNow.window ? (
              <Empty title="No blocks indexed yet" />
            ) : (
              <div className="grid gap-8 sm:grid-cols-2">
                <div>
                  <div className="mb-3 text-sm text-stone">
                    <span className="serif tnum text-2xl text-ink">{fmtInt(d.inscriptionsNow.total)}</span> inscriptions revealed in {d.inscriptionsNow.window.blocksIndexed} blocks
                  </div>
                  <BarList items={d.inscriptionsNow.types.slice(0, 5).map((t) => ({ label: <Mono>{t.type}</Mono>, value: t.count, href: `/ordinals?type=${encodeURIComponent(t.type)}` }))} />
                </div>
                <div>
                  <div className="eyebrow mb-3">Text protocols detected</div>
                  {d.inscriptionsNow.protocols.length ? (
                    <BarList items={d.inscriptionsNow.protocols.slice(0, 5).map((p) => ({ label: <span>{p.protocol}{p.op ? ` · ${p.op}` : ""}</span>, value: p.count, href: `/ordinals?protocol=${encodeURIComponent(p.protocol)}` }))} />
                  ) : (
                    <p className="text-sm text-stone">No JSON text protocols in this window.</p>
                  )}
                </div>
              </div>
            )}
          </Section>
        </div>

        <aside>
          {/* Live feed */}
          <Section eyebrow="Feed" title="As it happens">
            {d.feed.length === 0 ? <Empty title="Waiting for the first block" /> : <Feed items={d.feed} />}
          </Section>

          {/* Notable movements */}
          <Section eyebrow="Movements" title="Notable movements" actions={<TextLink href="/network#movements">More</TextLink>}>
            {d.notable.length === 0 ? (
              <p className="text-sm text-stone">No transactions above the large-value, consolidation or fan-out thresholds in indexed blocks.</p>
            ) : (
              <ul className="divide-y divide-rule">
                {d.notable.map((m) => (
                  <li key={m.txid} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link href={`/network/tx/${m.txid}`} className="min-w-0 hover:text-bronze">
                      <div className="tnum">{fmtBtc(m.totalOutSats.toString())}</div>
                      <div className="truncate font-mono text-[11.5px] text-stone">{m.txid.slice(0, 16)}…</div>
                    </Link>
                    <div className="text-right text-xs text-stone">
                      <div>{m.kind.replace("_", " ").toLowerCase()}</div>
                      <div className="tnum">block {fmtInt(m.blockHeight)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Agent & treasury */}
          <Section eyebrow="Agent" title="Last 24 hours">
            <Panel>
              <dl className="grid grid-cols-2 gap-y-4 text-sm">
                <Mini label="Blocks indexed" v={fmtInt(c.blocks)} />
                <Mini label="Etchings" v={fmtInt(c.etchings)} />
                <Mini label="Inscriptions" v={fmtInt(c.inscriptions)} />
                <Mini label="Rune mints" v={fmtInt(c.mints)} />
                {(["OBSERVED", "ROUTINE"] as const).map((s) => (
                  <Mini key={s} label={s === "OBSERVED" ? "Observations" : "Routine (silent)"} v={fmtInt(d.eventCounts.find((e) => e.status === s)?._count ?? 0)} />
                ))}
              </dl>
            </Panel>
          </Section>

          <Section eyebrow="Treasury" title="Treasury" actions={<TextLink href="/treasury">Open</TextLink>}>
            <Panel>
              {!d.treasury.configured ? (
                <p className="text-sm leading-relaxed text-stone">No treasury wallet is configured. Balances are never shown until a real wallet is added and read from the chain.</p>
              ) : (
                <div className="space-y-3 text-sm">
                  <div>
                    <div className="eyebrow mb-1">Balance</div>
                    <div className="serif tnum text-2xl">{d.treasury.totalSats !== null ? fmtBtc(d.treasury.totalSats) : "Unavailable"}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {d.treasury.policy.emergencyPaused ? <Tag tone="rust">Emergency pause</Tag> : <Tag tone="moss">Policy active</Tag>}
                    <Tag tone="muted">{d.treasury.pendingProposals} pending proposals</Tag>
                  </div>
                </div>
              )}
            </Panel>
          </Section>
        </aside>
      </div>
    </Page>
  );
}

function Mini({ label, v }: { label: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-stone">{label}</dt>
      <dd className="serif tnum text-xl text-ink">{v}</dd>
    </div>
  );
}

const feedIcon = { block: Blocks, etching: Sparkles, event: Radio, movement: ArrowRight, observation: ScrollText } as const;

function Feed({ items }: { items: FeedItem[] }) {
  return (
    <ol className="relative space-y-0.5">
      {items.map((it) => {
        const Icon = feedIcon[it.kind] ?? Gem;
        return (
          <li key={it.id}>
            <Link href={it.href} className="group -mx-2 flex gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-sunk/70">
              <Icon className={cn("mt-0.5 size-4 shrink-0", it.kind === "event" ? "text-bronze" : "text-stone-2")} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13.5px] text-ink group-hover:text-bronze">{it.title}</span>
                  <span className="shrink-0 text-[11px] text-stone">{timeAgo(it.time)}</span>
                </div>
                <div className="truncate text-xs text-stone">{it.detail}</div>
              </div>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

function HeroChip({ label, value, accent }: { label: string; value: string; accent?: "ember" | "lapis" }) {
  return (
    <div className="min-w-0 rounded-xl border border-night-rule bg-white/[0.03] px-2.5 py-2.5 sm:px-3">
      <div className="flex items-center gap-1.5 whitespace-nowrap text-[10px] uppercase tracking-[0.1em] text-night-dim sm:text-[10.5px] sm:tracking-[0.12em]">
        {accent && <span className={cn("size-1.5 rounded-full", accent === "ember" ? "bg-ember" : "bg-[#9cc0ff]")} />}
        {label}
      </div>
      <div className="serif tnum mt-1 truncate text-[1.02rem] leading-none text-night-ink sm:text-[1.2rem]">{value}</div>
    </div>
  );
}
