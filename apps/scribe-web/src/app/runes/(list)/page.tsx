import Link from "next/link";
import type { Metadata } from "next";
import { listRunes, runeActivity, runeEvents, type RuneSort } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, Tag, Empty, Mono, Table, TextLink } from "@/components/ui";
import { Segmented, SearchForm, Pager } from "@/components/filters";
import { BarList } from "@/components/bars";
import { AutoRefresh } from "@/components/client/misc";
import { KindTag, CommitTag } from "@/components/rune-tags";
import { fmtInt, fmtRune, short, fmtCap } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rune intelligence" };

type SP = Promise<Record<string, string | undefined>>;
const PAGE = 30;
const sorts: RuneSort[] = ["recent", "mints", "activity", "name"];
const filters = ["all", "observed", "open", "closed"] as const;
const kinds = ["all", "ETCHING", "MINT", "TRANSFER", "BURN", "CENOTAPH"];

export default async function RunesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const sort = sorts.includes(sp.sort as RuneSort) ? (sp.sort as RuneSort) : "recent";
  const filter = (filters as readonly string[]).includes(sp.filter ?? "") ? (sp.filter as (typeof filters)[number]) : "all";
  const kind = kinds.includes(sp.kind ?? "") ? sp.kind! : "all";
  const page = Math.max(1, Number(sp.page) || 1);
  const [list, activity, events] = await Promise.all([
    listRunes({ q: sp.q, sort, filter, limit: PAGE, offset: (page - 1) * PAGE }),
    runeActivity(12, 8),
    runeEvents({ kind: kind === "all" ? undefined : kind, limit: 25 }),
  ]);
  const params = { q: sp.q, sort, filter, kind };

  return (
    <Page>
      <AutoRefresh ms={30_000} />
      <PageHeader
        eyebrow="Rune intelligence"
        title="Runes, as they are written"
        lede="Every etching, mint, transfer and burn here was decoded by Scribe from the raw Runestone in a block it indexed. Supply and holder counts come from a protocol indexer when one is configured, and are labelled as such."
      />

      {activity.window && (
        <Section eyebrow={`Blocks ${fmtInt(activity.window.from)}–${fmtInt(activity.window.to)}`} title="Most active right now">
          <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
            {activity.runes.length ? (
              <BarList items={activity.runes.map((r) => ({ label: <span className="font-medium">{r.rune.symbol ? `${r.rune.symbol} ` : ""}{r.rune.spacedName}</span>, value: r.mints + r.transfers, href: `/runes/${encodeURIComponent(r.rune.id)}`, note: `events · ${fmtInt(r.mints)} mints${r.prevMints !== null ? ` (prev ${fmtInt(r.prevMints)})` : ""}, ${fmtInt(r.transfers)} transfers` }))} />
            ) : (
              <Empty title="Quiet window">No rune mints or transfers in the last indexed blocks.</Empty>
            )}
            <Panel>
              <dl className="grid grid-cols-2 gap-y-5 text-sm">
                {(
                  [
                    ["Runestones", activity.totals?.runestones],
                    ["Etchings", activity.totals?.etchings],
                    ["Mints", activity.totals?.mints],
                    ["Transfers", activity.totals?.transfers],
                    ["Burn edicts", activity.totals?.burns],
                    ["Cenotaphs", activity.totals?.cenotaphs],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-stone">{k}</dt>
                    <dd className="serif tnum text-xl">{fmtInt(v ?? 0)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-xs leading-relaxed text-stone">Counted over {activity.window.blocksIndexed} indexed blocks. Burns are edicts sent to an OP_RETURN output; cenotaphs burn whatever runes their inputs carried.</p>
            </Panel>
          </div>
        </Section>
      )}

      <Section eyebrow="Directory" title="Runes Scribe knows">
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SearchForm action="/runes" value={sp.q} placeholder="Name (DOG•GO…) or id (840000:3)" keep={{ sort, filter }} />
          <div className="flex flex-wrap gap-2">
            <Segmented base="/runes" params={params} name="filter" value={filter} options={[{ value: "all", label: "All" }, { value: "observed", label: "Etched while watching" }, { value: "open", label: "Open mint" }, { value: "closed", label: "Fixed" }]} />
            <Segmented base="/runes" params={params} name="sort" value={sort} options={[{ value: "recent", label: "Newest" }, { value: "mints", label: "Mints" }, { value: "activity", label: "Active" }, { value: "name", label: "A–Z" }]} />
          </div>
        </div>
        {list.items.length === 0 ? (
          <Empty title={sp.q ? `No rune matching “${sp.q}”` : "No runes indexed yet"}>
            {sp.q ? "Scribe only lists runes it has seen etched or active in indexed blocks. Older runes are added automatically the first time they are minted or transferred while Scribe is watching." : "Runes appear as the agent indexes blocks."}
          </Empty>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <th>Rune</th>
                  <th>ID</th>
                  <th className="hidden md:table-cell">Terms</th>
                  <th className="text-right">Mints seen</th>
                  <th className="hidden text-right sm:table-cell">Transfers seen</th>
                  <th className="hidden lg:table-cell">Commitment</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/runes/${encodeURIComponent(r.id)}`} className="font-medium text-ink hover:text-bronze">
                        {r.symbol && <span className="mr-1.5">{r.symbol}</span>}
                        {r.spacedName}
                      </Link>
                      {!r.observedEtching && <span className="ml-2 text-xs text-stone">etched earlier</span>}
                    </td>
                    <td><Mono className="text-ink-2">{r.id}</Mono></td>
                    <td className="hidden text-ink-2 md:table-cell">{r.termsAmount ? `${fmtRune(r.termsAmount.toFixed(), r.divisibility)} per mint${r.termsCap ? ` · cap ${fmtCap(r.termsCap.toFixed())}` : ""}` : "Premine only"}</td>
                    <td className="tnum text-right">{fmtInt(r.mintsObserved)}</td>
                    <td className="tnum hidden text-right sm:table-cell">{fmtInt(r.transfersObserved)}</td>
                    <td className="hidden lg:table-cell"><CommitTag s={r.commitmentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-3 text-xs text-stone">{fmtInt(list.total)} runes</div>
            <Pager base="/runes" params={params} page={page} hasMore={page * PAGE < list.total} />
          </>
        )}
      </Section>

      <Section eyebrow="Events" title="Latest rune events" id="events">
        <div className="mb-5">
          <Segmented base="/runes" params={params} name="kind" value={kind} options={kinds.map((k) => ({ value: k, label: k === "all" ? "All" : k[0] + k.slice(1).toLowerCase() }))} />
        </div>
        {events.length === 0 ? (
          <Empty title="No events of this kind yet" />
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Kind</th>
                <th>Rune</th>
                <th className="text-right">Amount</th>
                <th>Transaction</th>
                <th className="text-right">Block</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id.toString()}>
                  <td><KindTag k={e.kind} /></td>
                  <td>{e.rune ? <Link href={`/runes/${encodeURIComponent(e.runeId!)}`} className="hover:text-bronze">{e.rune.symbol ? `${e.rune.symbol} ` : ""}{e.rune.spacedName}</Link> : <span className="text-stone">{e.kind === "CENOTAPH" ? "—" : "resolving…"}</span>}</td>
                  <td className="tnum text-right font-mono text-[12.5px]">{e.amount !== null && e.rune ? fmtRune(e.amount.toFixed(), e.rune.divisibility) : "—"}</td>
                  <td><TextLink href={`/network/tx/${e.txid}`}><Mono>{short(e.txid, 8)}</Mono></TextLink></td>
                  <td className="tnum text-right"><TextLink href={`/network/block/${e.blockHeight}`}>{fmtInt(e.blockHeight)}</TextLink></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </Page>
  );
}

