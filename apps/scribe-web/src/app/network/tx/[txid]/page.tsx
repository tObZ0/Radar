import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { txDetail } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, KV, Tag, Mono, Table, TextLink, Notice } from "@/components/ui";
import { KindTag } from "@/components/rune-tags";
import { CopyButton } from "@/components/client/misc";
import { fmtInt, fmtBtc, fmtBytes, fmtRune, short, fmtDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
type Params = Promise<{ txid: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { txid } = await params;
  return { title: `Transaction ${txid.slice(0, 10)}…` };
}

export default async function TxPage({ params }: { params: Params }) {
  const { txid: raw } = await params;
  const txid = raw.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(txid)) notFound();
  let d: Awaited<ReturnType<typeof txDetail>>;
  try {
    d = await txDetail(txid);
  } catch (e) {
    if (/404|not found|Transaction not found|Invalid hex/i.test(e instanceof Error ? e.message : String(e))) notFound();
    throw e;
  }
  const t = d.tx;
  const vsize = Math.ceil(t.weight / 4);
  const outTotal = t.vout.reduce((a, o) => a + o.valueSats, 0);
  const meta = new Map(d.runeMeta.map((r) => [r.id, r]));
  const rs = d.runestone as { kind?: string; flaw?: string; edicts?: unknown[]; pointer?: string | null; mint?: unknown } | null;

  return (
    <Page>
      <PageHeader
        eyebrow={t.status.confirmed ? `Confirmed transaction${d.txIndex !== null ? ` · index ${d.txIndex}` : ""}` : "Unconfirmed transaction"}
        title={<span className="flex items-center gap-2 break-all font-mono text-[1.1rem] sm:text-[1.35rem]">{txid}<CopyButton text={txid} /></span>}
        lede={t.status.blockHeight !== null ? <>In block <TextLink href={`/network/block/${t.status.blockHeight}`}>{fmtInt(t.status.blockHeight)}</TextLink>{t.status.blockTime ? `, ${fmtDateTime(new Date(t.status.blockTime * 1000))}` : ""}.</> : "Waiting in the mempool."}
        actions={
          <div className="flex flex-wrap gap-2">
            {rs && <Tag tone={rs.kind === "cenotaph" ? "rust" : "bronze"}>{rs.kind === "cenotaph" ? "cenotaph" : "runestone"}</Tag>}
            {d.envelopes.length > 0 && <Tag tone="bronze">{d.envelopes.length} inscription{d.envelopes.length > 1 ? "s" : ""}</Tag>}
            {t.vin[0]?.isCoinbase && <Tag tone="neutral">coinbase</Tag>}
          </div>
        }
      />

      <Section eyebrow="Summary" title="Transaction">
        <div className="grid gap-x-12 lg:grid-cols-2">
          <KV
            rows={[
              ["Inputs / outputs", `${t.vin.length} / ${t.vout.length}`],
              ["Total output", fmtBtc(outTotal)],
              ["Fee", t.feeSats !== null ? `${fmtInt(t.feeSats)} sats · ${(t.feeSats / vsize).toFixed(2)} sat/vB` : "—"],
            ]}
          />
          <KV
            rows={[
              ["Size", `${fmtBytes(t.size)} · ${fmtInt(vsize)} vB · ${fmtInt(t.weight)} WU`],
              ["Version / locktime", `${t.version} / ${t.locktime}`],
              ["Status", t.status.confirmed ? "Confirmed" : "Unconfirmed"],
            ]}
          />
        </div>
      </Section>

      {rs && (
        <Section eyebrow="Runes" title="Runestone, decoded by Scribe">
          {rs.kind === "cenotaph" && (
            <div className="mb-4">
              <Notice tone="warn" title={`Cenotaph: ${String(rs.flaw ?? "malformed").replace(/_/g, " ")}`}>All runes carried by this transaction's inputs are burned. Any etching creates the rune with no premine and no mints.</Notice>
            </div>
          )}
          {d.etching && (
            <Panel className="mb-6">
              <div className="eyebrow mb-2">Etching</div>
              <div className="serif text-xl">
                {d.etching.symbol && <span className="mr-2 text-bronze">{d.etching.symbol}</span>}
                <Link href={`/runes/${encodeURIComponent(d.etching.runeId)}`} className="hover:text-bronze">{d.etching.spacedName}</Link>
                <span className="ml-3 font-mono text-sm text-stone">{d.etching.runeId}</span>
              </div>
              <div className="mt-2 text-sm text-ink-2">
                Divisibility {d.etching.divisibility} · premine {fmtRune(d.etching.premine, d.etching.divisibility)}
                {d.etching.terms?.amount ? ` · ${fmtRune(d.etching.terms.amount, d.etching.divisibility)} per mint` : ""}
                {d.etching.terms?.cap ? ` · cap ${fmtInt(d.etching.terms.cap)}` : ""}
                {d.etching.commitmentInput !== null ? ` · commitment in input ${d.etching.commitmentInput}` : ""}
              </div>
            </Panel>
          )}
          {d.runeEvents.length > 0 ? (
            <Table>
              <thead><tr><th>#</th><th>Kind</th><th>Rune</th><th className="text-right">Amount</th><th>To</th></tr></thead>
              <tbody>
                {d.runeEvents.map((e) => {
                  const r = e.runeId ? meta.get(e.runeId) : undefined;
                  const div = r?.divisibility ?? (d.etching && e.runeId === d.etching.runeId ? d.etching.divisibility : null);
                  return (
                    <tr key={e.seq}>
                      <td className="text-stone">{e.seq}</td>
                      <td><KindTag k={e.kind} /></td>
                      <td>{e.runeId ? <Link href={`/runes/${encodeURIComponent(e.runeId)}`} className="hover:text-bronze">{r ? `${r.symbol ?? ""} ${r.spacedName}`.trim() : e.runeId}</Link> : "—"}</td>
                      <td className="tnum text-right font-mono text-[12.5px]">{e.amount === null ? "—" : div !== null ? fmtRune(e.amount, div) : `${e.amount} (base units)`}</td>
                      <td className="text-ink-2">{e.kind === "BURN" ? "OP_RETURN (burned)" : e.address ? <TextLink href={`/network/address/${e.address}`}><Mono>{short(e.address, 8)}</Mono></TextLink> : e.vout !== null ? `vout ${e.vout}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : (
            !d.etching && <p className="text-sm text-stone">{t.status.confirmed ? "The runestone carries no edicts or mint." : "Rune events are resolved once the transaction confirms."}</p>
          )}
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-stone hover:text-ink">Raw decoded runestone</summary>
            <pre className="mt-2 overflow-auto rounded-xl border border-rule bg-sunk/50 p-4 font-mono text-[12px] leading-relaxed text-ink-2">{JSON.stringify(d.runestone, null, 2)}</pre>
          </details>
        </Section>
      )}

      {d.envelopes.length > 0 && (
        <Section eyebrow="Ordinals" title="Inscription envelopes">
          <Table>
            <thead><tr><th>Inscription</th><th>Content type</th><th className="text-right">Size</th><th>Notes</th></tr></thead>
            <tbody>
              {d.envelopes.map((e) => (
                <tr key={e.id}>
                  <td><TextLink href={`/ordinals/${e.id}`}><Mono>{short(e.id, 8)}</Mono></TextLink></td>
                  <td><Mono>{e.contentType ?? "undeclared"}</Mono></td>
                  <td className="tnum text-right">{fmtBytes(e.contentLength)}</td>
                  <td className="text-ink-2">{[e.delegate && "delegate", e.parents.length && `${e.parents.length} parent(s)`, e.metaprotocol, e.pointer !== null && `pointer ${e.pointer}`].filter(Boolean).join(" · ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>
      )}

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section eyebrow={`${t.vin.length} inputs`} title="From">
          <ul className="divide-y divide-rule text-sm">
            {t.vin.slice(0, 60).map((i, n) => (
              <li key={n} className="flex items-center justify-between gap-3 py-2">
                {i.isCoinbase ? <span className="text-stone">Coinbase (new coins)</span> : i.address ? <TextLink href={`/network/address/${i.address}`}><Mono>{short(i.address, 10)}</Mono></TextLink> : <TextLink href={`/network/tx/${i.txid}`}><Mono>{short(i.txid, 6)}:{i.vout}</Mono></TextLink>}
                <span className="tnum font-mono text-[12.5px] text-ink-2">{i.valueSats !== null ? fmtBtc(i.valueSats) : ""}</span>
              </li>
            ))}
            {t.vin.length > 60 && <li className="py-2 text-xs text-stone">…and {fmtInt(t.vin.length - 60)} more inputs</li>}
          </ul>
        </Section>
        <Section eyebrow={`${t.vout.length} outputs`} title="To">
          <ul className="divide-y divide-rule text-sm">
            {t.vout.slice(0, 60).map((o) => (
              <li key={o.n} className="flex items-center justify-between gap-3 py-2">
                <span className="flex items-center gap-2">
                  <span className="w-6 text-right text-xs text-stone">{o.n}</span>
                  {o.address ? <TextLink href={`/network/address/${o.address}`}><Mono>{short(o.address, 10)}</Mono></TextLink> : <Mono className="text-stone">{o.type === "op_return" ? "OP_RETURN" : o.type}</Mono>}
                </span>
                <span className="tnum font-mono text-[12.5px] text-ink-2">{fmtBtc(o.valueSats)}</span>
              </li>
            ))}
            {t.vout.length > 60 && <li className="py-2 text-xs text-stone">…and {fmtInt(t.vout.length - 60)} more outputs</li>}
          </ul>
        </Section>
      </div>
    </Page>
  );
}
