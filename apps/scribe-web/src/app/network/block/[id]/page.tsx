import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { blockDetail } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, KV, Tag, Empty, Mono, Table, TextLink, Notice } from "@/components/ui";
import { BarList } from "@/components/bars";
import { CopyButton } from "@/components/client/misc";
import { fmtInt, fmtBtc, fmtBytes, short, fmtDateTime, timeAgo } from "@/lib/utils";

export const dynamic = "force-dynamic";
type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  return { title: /^\d+$/.test(id) ? `Block ${id}` : `Block ${id.slice(0, 12)}…` };
}

export default async function BlockPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!/^\d{1,7}$/.test(id) && !/^[0-9a-f]{64}$/i.test(id)) notFound();
  let d: Awaited<ReturnType<typeof blockDetail>>;
  try {
    d = await blockDetail(id.toLowerCase());
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/404|not found|Block not found/i.test(msg)) notFound();
    throw e;
  }
  if (!d) notFound();
  const s = d.summary;
  const ix = d.indexed;

  return (
    <Page>
      <PageHeader
        eyebrow={`Block · ${timeAgo(s.time)}`}
        title={<span className="tnum">{fmtInt(s.height)}</span>}
        lede={<span className="flex flex-wrap items-center gap-1 font-mono text-[13px]">{s.hash}<CopyButton text={s.hash} /></span>}
        actions={
          <div className="flex gap-2">
            <Link href={`/network/block/${s.height - 1}`} className="rounded-xl border border-rule-strong px-3 py-1.5 text-sm hover:bg-sunk">← {fmtInt(s.height - 1)}</Link>
            <Link href={`/network/block/${s.height + 1}`} className="rounded-xl border border-rule-strong px-3 py-1.5 text-sm hover:bg-sunk">{fmtInt(s.height + 1)} →</Link>
          </div>
        }
      />
      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section eyebrow="Header & totals" title="Block">
          <KV
            rows={[
              ["Mined", fmtDateTime(new Date(s.time * 1000))],
              ["Transactions", fmtInt(s.txCount)],
              ["Size", `${fmtBytes(s.size)} · ${fmtInt(s.weight)} WU`],
              ["Pool", s.pool ?? "—"],
              ["Reward (subsidy + fees)", s.rewardSats !== null ? fmtBtc(s.rewardSats) : ix ? fmtBtc(ix.rewardSats.toString()) : "—"],
              ["Total fees", s.totalFeesSats !== null ? fmtBtc(s.totalFeesSats) : "—"],
              ["Median fee rate", s.medianFeeRate !== null ? `${s.medianFeeRate.toFixed(1)} sat/vB` : "—"],
              ["Difficulty", s.difficulty !== null ? fmtInt(Math.round(s.difficulty)) : "—"],
              ["Coinbase tag", ix?.coinbaseTag ? <Mono key="cb">{ix.coinbaseTag}</Mono> : "—"],
            ]}
          />
        </Section>
        <Section eyebrow="Decoded by Scribe" title="Runes & inscriptions">
          {!ix ? (
            <Notice title="Not indexed">Scribe has not indexed this block, so its runestones and inscriptions are not counted here. Individual transactions can still be decoded from their pages.</Notice>
          ) : (
            <>
              <dl className="mb-6 grid grid-cols-3 gap-4 text-sm">
                {(
                  [
                    ["Runestones", ix.runestones],
                    ["Etchings", ix.etchings],
                    ["Mints", ix.mints],
                    ["Transfers", ix.transfers],
                    ["Cenotaphs", ix.cenotaphs],
                    ["Inscriptions", ix.inscriptions],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-stone">{k}</dt>
                    <dd className="serif tnum text-xl">{fmtInt(v)}</dd>
                  </div>
                ))}
              </dl>
              {d.topRunes.length > 0 && (
                <>
                  <div className="eyebrow mb-3">Most active runes</div>
                  <BarList items={d.topRunes.map((t) => ({ label: `${t.rune.symbol ?? ""} ${t.rune.spacedName}`.trim(), value: t.mints + t.transfers, href: `/runes/${encodeURIComponent(t.runeId)}`, note: `events · ${t.mints} mints, ${t.transfers} transfers` }))} />
                </>
              )}
              {d.inscriptionTypes.length > 0 && (
                <div className="mt-6">
                  <div className="eyebrow mb-3">Inscriptions by type</div>
                  <BarList items={d.inscriptionTypes.map((t) => ({ label: <Mono>{t.type}</Mono>, value: t.count, href: `/ordinals?height=${s.height}&type=${encodeURIComponent(t.type)}` }))} />
                </div>
              )}
            </>
          )}
        </Section>
      </div>

      {d.etchings.length > 0 && (
        <Section eyebrow="Etchings" title={`${d.etchings.length} rune${d.etchings.length === 1 ? "" : "s"} etched in this block`}>
          <div className="flex flex-wrap gap-2">
            {d.etchings.map((r) => (
              <Link key={r.id} href={`/runes/${encodeURIComponent(r.id)}`} className="rounded-xl border border-rule bg-raised px-3 py-2 text-sm shadow-soft hover:border-bronze/40">
                <span className="mr-1.5">{r.symbol ?? "¤"}</span>
                {r.spacedName}
                <span className="ml-2 font-mono text-[11px] text-stone">{r.id}</span>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {d.notable.length > 0 && (
        <Section eyebrow="Movements" title="Notable transactions">
          <Table>
            <thead><tr><th>Transaction</th><th>Pattern</th><th className="text-right">Value out</th></tr></thead>
            <tbody>
              {d.notable.map((n) => (
                <tr key={n.txid}>
                  <td><TextLink href={`/network/tx/${n.txid}`}><Mono>{short(n.txid, 10)}</Mono></TextLink></td>
                  <td><Tag tone="neutral">{n.kind.replace("_", " ").toLowerCase()}</Tag></td>
                  <td className="tnum text-right">{fmtBtc(n.totalOutSats.toString(), 2)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>
      )}
      {ix && d.etchings.length === 0 && d.notable.length === 0 && <Empty title="Nothing notable">No etchings or notable movements in this block.</Empty>}
    </Page>
  );
}
