import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runeDetail } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, KV, Tag, DataBadge, Empty, Mono, Table, TextLink, Notice } from "@/components/ui";
import { KindTag, CommitTag } from "@/components/rune-tags";
import { BlockBars } from "@/components/client/block-bars";
import { CopyButton } from "@/components/client/misc";
import { fmtInt, fmtRune, short, fmtDateTime, U128_MAX_STR } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  return { title: decodeURIComponent(id) };
}

export default async function RunePage({ params }: { params: Params }) {
  const { id } = await params;
  const d = await runeDetail(id);
  if (!d) notFound();
  const r = d.rune;
  const div = r.divisibility;
  const counts = Object.fromEntries(d.eventCounts.map((c) => [c.kind, c._count])) as Record<string, number>;
  const idx = d.enrichment.ok ? d.enrichment.value : null;
  const openWindow = r.termsHeightStart !== null || r.termsHeightEnd !== null || r.termsOffsetStart !== null || r.termsOffsetEnd !== null;
  const start = [r.termsHeightStart, r.termsOffsetStart !== null ? BigInt(r.etchingHeight) + r.termsOffsetStart : null].filter((x): x is bigint => x !== null);
  const end = [r.termsHeightEnd, r.termsOffsetEnd !== null ? BigInt(r.etchingHeight) + r.termsOffsetEnd : null].filter((x): x is bigint => x !== null);
  const mintStart = start.length ? start.reduce((a, b) => (a > b ? a : b)) : null;
  const mintEnd = end.length ? end.reduce((a, b) => (a < b ? a : b)) : null;

  return (
    <Page>
      <PageHeader
        eyebrow={`Rune ${r.id}`}
        title={
          <span className="flex flex-wrap items-baseline gap-3">
            {r.symbol && <span className="text-bronze">{r.symbol}</span>}
            <span className="break-all">{r.spacedName}</span>
          </span>
        }
        lede={
          r.id === "1:0" ? (
            <>The genesis rune. It is defined by the protocol itself rather than by an etching transaction, and is mintable from block 840,000 until block 1,050,000.</>
          ) : r.observedEtching ? (
            <>Etched in block <TextLink href={`/network/block/${r.etchingHeight}`}>{fmtInt(r.etchingHeight)}</TextLink>{r.etchingTime ? `, ${fmtDateTime(r.etchingTime)}` : ""}, while Scribe was watching.</>
          ) : (
            <>Etched in block <TextLink href={`/network/block/${r.etchingHeight}`}>{fmtInt(r.etchingHeight)}</TextLink>, before Scribe began indexing. Its etching was decoded from the original transaction when it first became active.</>
          )
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {r.termsAmount ? <Tag tone="moss">open mint terms</Tag> : <Tag tone="muted">premine only</Tag>}
            {r.turbo && <Tag tone="neutral">turbo</Tag>}
            {r.reservedName && <Tag tone="muted">reserved name</Tag>}
            <CommitTag s={r.commitmentStatus} />
          </div>
        }
      />

      <div className="grid gap-x-12 gap-y-2 lg:grid-cols-[1fr_1fr]">
        <Section eyebrow="Etching" title="As written on-chain">
          <KV
            rows={[
              ["Rune ID", <span className="flex items-center gap-1" key="id"><Mono>{r.id}</Mono><CopyButton text={r.id} /></span>],
              ["Name", <Mono key="n">{r.spacedName}</Mono>],
              ["Rune number", <Mono key="num">{r.number.toFixed()}</Mono>],
              ["Divisibility", r.divisibility],
              ["Symbol", r.symbol ?? "¤ (default)"],
              ["Premine", `${fmtRune(r.premine.toFixed(), div)}`],
              ["Mint amount", r.termsAmount ? fmtRune(r.termsAmount.toFixed(), div) : "—"],
              ["Mint cap", r.termsCap ? r.termsCap.toFixed() === U128_MAX_STR ? "unlimited" : `${fmtInt(r.termsCap.toFixed())} mints` : "—"],
              ["Mint window", openWindow ? `${mintStart !== null ? `from ${fmtInt(mintStart.toString())}` : "from etching"} ${mintEnd !== null ? `until ${fmtInt(mintEnd.toString())}` : "· no end"}` : r.termsAmount ? "Unbounded by height" : "—"],
              ["Etching tx", r.id === "1:0" ? "none (protocol-defined)" : <TextLink key="tx" href={`/network/tx/${r.etchingTxid}`}><Mono>{short(r.etchingTxid, 10)}</Mono></TextLink>],
              ["Commitment input", r.commitmentInput ?? "—"],
            ]}
          />
        </Section>

        <Section eyebrow="Supply & holders" title="From a protocol indexer" actions={<DataBadge status={d.enrichment.ok ? "live" : "unavailable"} source={d.enrichment.ok ? d.enrichment.source : undefined} reason={d.enrichment.ok ? undefined : d.enrichment.reason} />}>
          {idx ? (
            <KV
              rows={[
                ["Total supply", fmtRune(idx.supply, div)],
                ["Total mints", fmtInt(idx.mints)],
                ["Burned", fmtRune(idx.burned, div)],
                ["Holders", fmtInt(idx.holders)],
                ["Mintable now", idx.mintable === null ? "—" : idx.mintable ? "Yes" : "No"],
              ]}
            />
          ) : (
            <Notice title="Supply and holder data unavailable">
              Supply, total mints and holders need a full rune index from genesis. Scribe does not estimate them. Configure an ord server, UniSat or Hiro in <TextLink href="/settings">Settings</TextLink>.
              <div className="mt-1 text-xs text-stone">{!d.enrichment.ok && d.enrichment.reason}</div>
            </Notice>
          )}
          <div className="mt-6">
            <div className="eyebrow mb-3">Observed by Scribe{d.indexedFrom ? ` since block ${fmtInt(d.indexedFrom)}` : ""}</div>
            <dl className="grid grid-cols-4 gap-4 text-sm">
              {(["MINT", "TRANSFER", "BURN", "ETCHING"] as const).map((k) => (
                <div key={k}>
                  <dt className="text-xs text-stone">{k[0] + k.slice(1).toLowerCase()}s</dt>
                  <dd className="serif tnum text-xl">{fmtInt(counts[k] ?? 0)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Section>
      </div>

      <Section eyebrow="Activity" title="Mints and transfers per block">
        <Panel>
          <BlockBars label={`Activity for ${r.spacedName}`} rows={d.stats.map((s) => ({ height: s.blockHeight, value: s.mints + s.transfers, note: `(${s.mints} mints, ${s.transfers} transfers${s.burns ? `, ${s.burns} burns` : ""})` }))} />
        </Panel>
      </Section>

      {d.holders.ok && d.holders.value.length > 0 && (
        <Section eyebrow={`Top holders · ${d.holders.source}`} title="Largest balances">
          <Table>
            <thead><tr><th>Address</th><th className="text-right">Balance</th></tr></thead>
            <tbody>
              {d.holders.value.map((h) => (
                <tr key={h.address}>
                  <td><TextLink href={`/network/address/${h.address}`}><Mono>{short(h.address, 10)}</Mono></TextLink></td>
                  <td className="tnum text-right font-mono text-[12.5px]">{fmtRune(h.amount, div)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>
      )}

      <Section eyebrow="Evidence" title="Recent events">
        {d.events.length === 0 ? (
          <Empty title="No events recorded yet" />
        ) : (
          <Table>
            <thead><tr><th>Kind</th><th className="text-right">Amount</th><th>Output</th><th>Transaction</th><th className="text-right">Block</th></tr></thead>
            <tbody>
              {d.events.map((e) => (
                <tr key={e.id.toString()}>
                  <td><KindTag k={e.kind} /></td>
                  <td className="tnum text-right font-mono text-[12.5px]">{e.amount !== null ? fmtRune(e.amount.toFixed(), div) : e.kind === "MINT" && r.termsAmount ? <span title="Mint amount from the rune's terms">{fmtRune(r.termsAmount.toFixed(), div)}</span> : "—"}</td>
                  <td className="text-ink-2">{e.address ? <TextLink href={`/network/address/${e.address}`}><Mono>{short(e.address, 8)}</Mono></TextLink> : e.vout !== null ? <Mono>vout {e.vout}</Mono> : "—"}</td>
                  <td><TextLink href={`/network/tx/${e.txid}`}><Mono>{short(e.txid, 8)}</Mono></TextLink></td>
                  <td className="tnum text-right"><Link className="hover:text-bronze" href={`/network/block/${e.blockHeight}`}>{fmtInt(e.blockHeight)}</Link></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </Page>
  );
}
