import Link from "next/link";
import type { Metadata } from "next";
import type { Measured } from "@scribe/core";
import { networkPage } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, Stat, StatRow, DataBadge, Empty, Mono, Table, TextLink, Notice } from "@/components/ui";
import { GlobalSearch } from "@/components/client/search";
import { AutoRefresh } from "@/components/client/misc";
import { Sparkline } from "@/components/client/sparkline";
import { fmtInt, fmtBtc, fmtBytes, fmtHashrate, fmtCompact, short, timeAgo, fmtDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bitcoin network" };

const val = <T,>(m: Measured<T>) => (m.status === "live" ? m.value : null);
const why = <T,>(m: Measured<T>) => (m.status === "unavailable" ? m.reason : null);

export default async function NetworkPage() {
  const d = await networkPage();
  const { tip, fees, mempool, adj, hashrate } = d.now;
  const f = val(fees);
  const m = val(mempool);
  const a = val(adj);
  const h = val(hashrate);
  const blocks = val(d.blocks);
  const recent = val(d.recentTxs);
  const indexed = new Map(d.indexed.map((b) => [b.height, b]));

  return (
    <Page>
      <AutoRefresh ms={20_000} />
      <PageHeader
        eyebrow="Bitcoin network"
        title="Blocks, fees and the mempool"
        lede="Live figures from the configured chain source. Every number is labelled with where it came from; anything Scribe could not read is shown as unavailable rather than guessed."
        actions={<DataBadge status={tip.status} source={tip.status === "live" ? tip.source : undefined} reason={why(tip) ?? undefined} />}
      />
      <div className="mb-12 max-w-2xl">
        <GlobalSearch large placeholder="Block height or hash, transaction id, or address" />
      </div>

      <Section eyebrow="Now" title="Network state">
        <StatRow>
          <Stat label="Height" value={val(tip) !== null ? fmtInt(val(tip)) : null} unavailable={why(tip)} />
          <Stat label="Fastest fee" value={f ? `${f.fastest} sat/vB` : null} unavailable={why(fees)} sub={f ? `30m ${f.halfHour} · 1h ${f.hour} · min ${f.minimum}` : undefined} />
          <Stat label="Mempool" value={m ? `${fmtInt(m.count)} txs` : null} unavailable={why(mempool)} sub={m ? `${(m.vsize / 1e6).toFixed(2)} MvB${m.totalFeeSats !== null ? ` · ${fmtBtc(m.totalFeeSats, 3)} in fees` : ""}` : undefined} />
          <Stat label="Hashrate (3-day est.)" value={h ? fmtHashrate(h.currentHashrate) : null} unavailable={why(hashrate)} sub={h ? `difficulty ${fmtCompact(h.currentDifficulty, 3)}` : undefined} />
          <Stat label="Retarget estimate" value={a ? `${a.difficultyChange > 0 ? "+" : ""}${a.difficultyChange.toFixed(2)}%` : null} unavailable={why(adj)} sub={a ? `${a.progressPercent.toFixed(0)}% through epoch · ${fmtInt(a.remainingBlocks)} left` : undefined} />
        </StatRow>
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section eyebrow="24 hours" title="Next-block fee rate">
          <Panel>
            <Sparkline label="Fastest fee over 24 hours" unit=" sat/vB" points={d.history.filter((s) => s.fastestFee !== null).map((s) => ({ t: s.takenAt.toISOString(), v: Math.round(s.fastestFee! * 10) / 10 }))} />
          </Panel>
        </Section>
        <Section eyebrow="24 hours" title="Mempool transactions">
          <Panel>
            <Sparkline label="Mempool transaction count over 24 hours" points={d.history.filter((s) => s.mempoolCount !== null).map((s) => ({ t: s.takenAt.toISOString(), v: s.mempoolCount! }))} />
          </Panel>
        </Section>
      </div>

      <Section eyebrow="Blocks" title="Latest blocks" actions={<DataBadge status={d.blocks.status} source={d.blocks.status === "live" ? d.blocks.source : undefined} reason={why(d.blocks) ?? undefined} />}>
        {!blocks ? (
          <Notice tone="warn" title="Block list unavailable">{why(d.blocks)}</Notice>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Height</th>
                <th className="hidden sm:table-cell">Mined</th>
                <th className="text-right">Txs</th>
                <th className="hidden text-right md:table-cell">Size</th>
                <th className="hidden text-right md:table-cell">Median fee</th>
                <th className="hidden lg:table-cell">Pool</th>
                <th className="text-right">Runestones / inscriptions</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((b) => {
                const ix = indexed.get(b.height);
                return (
                  <tr key={b.hash}>
                    <td><Link href={`/network/block/${b.height}`} className="tnum font-medium hover:text-bronze">{fmtInt(b.height)}</Link></td>
                    <td className="hidden text-stone sm:table-cell">{timeAgo(b.time)}</td>
                    <td className="tnum text-right">{fmtInt(b.txCount)}</td>
                    <td className="tnum hidden text-right md:table-cell">{fmtBytes(b.size)}</td>
                    <td className="tnum hidden text-right md:table-cell">{b.medianFeeRate !== null ? `${b.medianFeeRate.toFixed(1)} sat/vB` : "—"}</td>
                    <td className="hidden text-ink-2 lg:table-cell">{b.pool ?? "—"}</td>
                    <td className="tnum text-right">{ix ? `${fmtInt(ix.runestones)} / ${fmtInt(ix.inscriptions)}` : <span className="text-xs text-stone">not indexed</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-[1.2fr_1fr]">
        <Section eyebrow="Movements" title="Notable confirmed transactions" id="movements">
          {d.notable.length === 0 ? (
            <Empty title="None in indexed blocks">Large-value transfers, big consolidations and wide fan-outs are recorded here as Scribe indexes blocks.</Empty>
          ) : (
            <Table>
              <thead><tr><th>Transaction</th><th>Pattern</th><th className="text-right">Value out</th><th className="text-right">Block</th></tr></thead>
              <tbody>
                {d.notable.map((n) => (
                  <tr key={n.txid}>
                    <td><TextLink href={`/network/tx/${n.txid}`}><Mono>{short(n.txid, 8)}</Mono></TextLink></td>
                    <td className="text-ink-2">{n.kind.replace("_", " ").toLowerCase()} <span className="text-xs text-stone">({n.inputs} in · {n.outputs} out)</span></td>
                    <td className="tnum text-right">{fmtBtc(n.totalOutSats.toString())}</td>
                    <td className="tnum text-right"><TextLink href={`/network/block/${n.blockHeight}`}>{fmtInt(n.blockHeight)}</TextLink></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
        <Section eyebrow="Mempool" title="Just broadcast" actions={<DataBadge status={d.recentTxs.status} source={d.recentTxs.status === "live" ? d.recentTxs.source : undefined} reason={why(d.recentTxs) ?? undefined} />}>
          {!recent ? (
            <p className="text-sm text-stone">{why(d.recentTxs)}</p>
          ) : (
            <ul className="divide-y divide-rule">
              {recent.slice(0, 10).map((t) => (
                <li key={t.txid} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <TextLink href={`/network/tx/${t.txid}`}><Mono>{short(t.txid, 8)}</Mono></TextLink>
                  <span className="tnum text-right text-ink-2">{fmtBtc(t.valueSats, 4)} <span className="text-xs text-stone">· {(t.feeSats / t.vsize).toFixed(1)} sat/vB</span></span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-stone">Unconfirmed. Values are total outputs and include change. As of {fmtDateTime(new Date())}.</p>
        </Section>
      </div>
    </Page>
  );
}
