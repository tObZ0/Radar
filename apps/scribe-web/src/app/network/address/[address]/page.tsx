import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { addressDetail } from "@/lib/server/queries";
import { Page, PageHeader, Section, Stat, StatRow, DataBadge, Empty, Mono, Table, TextLink, Notice } from "@/components/ui";
import { CopyButton } from "@/components/client/misc";
import { fmtInt, fmtBtc, fmtRune, short, timeAgo, cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
type Params = Promise<{ address: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { address } = await params;
  return { title: `Address ${address.slice(0, 10)}…` };
}

export default async function AddressPage({ params }: { params: Params }) {
  const { address } = await params;
  const d = await addressDetail(decodeURIComponent(address));
  if (!d) notFound();
  const s = d.summary.status === "live" ? d.summary.value : null;
  const txs = d.txs.status === "live" ? d.txs.value : null;

  return (
    <Page>
      <PageHeader
        eyebrow="Address"
        title={<span className="flex items-center gap-2 break-all font-mono text-[1.1rem] sm:text-[1.35rem]">{d.address}<CopyButton text={d.address} /></span>}
        lede="Balances come from the configured chain source. Rune balances need a protocol indexer."
        actions={<DataBadge status={d.summary.status} source={d.summary.status === "live" ? d.summary.source : undefined} reason={d.summary.status === "unavailable" ? d.summary.reason : undefined} />}
      />
      {!s ? (
        <Notice tone="warn" title="Address data unavailable">{d.summary.status === "unavailable" ? d.summary.reason : null}</Notice>
      ) : (
        <Section>
          <StatRow className="lg:grid-cols-4">
            <Stat label="Confirmed balance" value={fmtBtc(s.balanceSats)} />
            <Stat label="Received" value={fmtBtc(s.fundedSats)} />
            <Stat label="Sent" value={fmtBtc(s.spentSats)} />
            <Stat label="Transactions" value={fmtInt(s.txCount)} sub={s.mempoolBalanceDeltaSats ? `${s.mempoolBalanceDeltaSats > 0 ? "+" : ""}${fmtBtc(s.mempoolBalanceDeltaSats)} pending` : undefined} />
          </StatRow>
        </Section>
      )}

      <div className="grid gap-x-12 lg:grid-cols-[1.4fr_1fr]">
        <Section eyebrow="History" title="Recent transactions">
          {!txs ? (
            <p className="text-sm text-stone">{d.txs.status === "unavailable" ? d.txs.reason : ""}</p>
          ) : txs.length === 0 ? (
            <Empty title="No transactions" />
          ) : (
            <Table>
              <thead><tr><th>Transaction</th><th className="text-right">Change</th><th className="text-right">Block</th></tr></thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.txid}>
                    <td><TextLink href={`/network/tx/${t.txid}`}><Mono>{short(t.txid, 10)}</Mono></TextLink></td>
                    <td className={cn("tnum text-right font-mono text-[12.5px]", t.deltaSats >= 0 ? "text-moss" : "text-ink-2")}>{t.deltaSats >= 0 ? "+" : ""}{fmtBtc(t.deltaSats)}</td>
                    <td className="tnum text-right">{t.status.blockHeight !== null ? <TextLink href={`/network/block/${t.status.blockHeight}`}>{fmtInt(t.status.blockHeight)}</TextLink> : <span className="text-xs text-amber">pending</span>}<div className="text-[11px] text-stone">{t.status.blockTime ? timeAgo(t.status.blockTime) : ""}</div></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
        <div>
          <Section eyebrow="Runes" title="Rune balances" actions={<DataBadge status={d.runes.ok ? "live" : "unavailable"} source={d.runes.ok ? d.runes.source : undefined} reason={d.runes.ok ? undefined : d.runes.reason} />}>
            {!d.runes.ok ? (
              <p className="text-sm text-stone">Requires a protocol indexer (ord, UniSat or Hiro).</p>
            ) : d.runes.value.length === 0 ? (
              <p className="text-sm text-stone">No rune balances.</p>
            ) : (
              <ul className="divide-y divide-rule text-sm">
                {d.runes.value.map((r) => (
                  <li key={r.runeId} className="flex justify-between gap-3 py-2">
                    <TextLink href={`/runes/${encodeURIComponent(r.runeId)}`}>{r.spacedName}</TextLink>
                    <span className="tnum font-mono text-[12.5px]">{fmtRune(r.amount, r.divisibility)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section eyebrow="Ordinals" title="Inscribed to this address">
            {d.inscriptions.length === 0 ? (
              <p className="text-sm text-stone">No inscriptions first sent here in indexed blocks.</p>
            ) : (
              <ul className="divide-y divide-rule text-sm">
                {d.inscriptions.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 py-2">
                    <TextLink href={`/ordinals/${i.id}`}><Mono>{short(i.id, 8)}</Mono></TextLink>
                    <Mono className="text-stone">{i.contentType ?? "undeclared"}</Mono>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </Page>
  );
}
