import Link from "next/link";
import type { Metadata } from "next";
import { inscriptionBreakdown, listInscriptions } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, Tag, Empty, Mono, Table, TextLink } from "@/components/ui";
import { Segmented, SearchForm } from "@/components/filters";
import { BarList } from "@/components/bars";
import { AutoRefresh } from "@/components/client/misc";
import { fmtInt, fmtBytes, short, timeAgo } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ordinals monitor" };

type SP = Promise<Record<string, string | undefined>>;
const TYPES = [
  { value: "", label: "All" },
  { value: "text/", label: "Text" },
  { value: "image/", label: "Image" },
  { value: "application/json", label: "JSON" },
  { value: "text/html", label: "HTML" },
  { value: "undeclared", label: "Undeclared" },
];

export default async function OrdinalsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const height = sp.height && /^\d+$/.test(sp.height) ? Number(sp.height) : undefined;
  const minBytes = sp.min && /^\d+$/.test(sp.min) ? Number(sp.min) : undefined;
  const before = sp.before?.match(/^(\d+)_(.+)$/);
  const [b, list] = await Promise.all([
    inscriptionBreakdown(12),
    listInscriptions({ q: sp.q, type: sp.type || undefined, protocol: sp.protocol || undefined, height, minBytes, limit: 40, beforeHeight: before ? Number(before[1]) : undefined, beforeId: before?.[2] }),
  ]);
  const params = { q: sp.q, type: sp.type, protocol: sp.protocol, height: sp.height, min: sp.min };
  const nextHref = list.next ? `/ordinals?${new URLSearchParams(Object.entries({ ...params, before: `${list.next.beforeHeight}_${list.next.beforeId}` }).filter((e): e is [string, string] => !!e[1]))}` : null;
  const filtered = Object.values(params).some(Boolean);

  return (
    <Page>
      <AutoRefresh ms={30_000} />
      <PageHeader
        eyebrow="Ordinals monitor"
        title="Inscriptions, as they are revealed"
        lede="Scribe parses every inscription envelope in the blocks it indexes: content type, size, parents, delegates, metaprotocols and JSON text protocols. Inscription numbers and current owners require a protocol indexer and are labelled when present. This is a monitor, not a marketplace."
      />

      {b.window && (
        <Section eyebrow={`Blocks ${fmtInt(b.window.from)}–${fmtInt(b.window.to)}`} title="Recent composition">
          <div className="grid gap-10 lg:grid-cols-3">
            <Panel>
              <div className="eyebrow mb-2">Revealed</div>
              <div className="serif tnum text-4xl">{fmtInt(b.total)}</div>
              <div className="mt-2 text-sm text-stone">{fmtBytes(Number(b.bytes))} of content across {b.window.blocksIndexed} blocks</div>
            </Panel>
            <div>
              <div className="eyebrow mb-3">By content type</div>
              <BarList items={b.types.slice(0, 6).map((t) => ({ label: <Mono>{t.type}</Mono>, value: t.count, href: `/ordinals?type=${encodeURIComponent(t.type)}` }))} />
            </div>
            <div>
              <div className="eyebrow mb-3">JSON text protocols</div>
              {b.protocols.length ? (
                <BarList items={b.protocols.slice(0, 6).map((p) => ({ label: `${p.protocol}${p.op ? ` · ${p.op}` : ""}`, value: p.count, href: `/ordinals?protocol=${encodeURIComponent(p.protocol)}` }))} />
              ) : (
                <p className="text-sm text-stone">None detected in this window.</p>
              )}
            </div>
          </div>
        </Section>
      )}

      <Section eyebrow="Index" title="Inscriptions in indexed blocks">
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SearchForm action="/ordinals" value={sp.q} placeholder="Inscription id, number, tick or address" keep={{ type: sp.type, protocol: sp.protocol }} />
          <Segmented base="/ordinals" params={params} name="type" value={sp.type ?? ""} options={TYPES} />
        </div>
        <form action="/ordinals" className="mb-6 flex flex-wrap items-end gap-3 text-sm">
          {sp.q && <input type="hidden" name="q" value={sp.q} />}
          {sp.type && <input type="hidden" name="type" value={sp.type} />}
          <label className="flex flex-col gap-1 text-xs text-stone">
            Block height
            <input name="height" defaultValue={sp.height} inputMode="numeric" className="field h-9 w-32 text-sm" placeholder="any" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-stone">
            Protocol
            <input name="protocol" defaultValue={sp.protocol} className="field h-9 w-32 text-sm" placeholder="brc-20, sns…" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-stone">
            Min size (bytes)
            <input name="min" defaultValue={sp.min} inputMode="numeric" className="field h-9 w-32 text-sm" placeholder="0" />
          </label>
          <button className="h-9 rounded-xl border border-rule-strong px-3 text-sm hover:bg-sunk">Apply</button>
          {filtered && <Link href="/ordinals" className="h-9 px-2 leading-9 text-stone hover:text-ink">Clear</Link>}
        </form>
        {list.items.length === 0 ? (
          <Empty title="No inscriptions match">{filtered ? "Try widening the filters. Only inscriptions revealed in blocks Scribe has indexed are listed; any inscription id can still be opened directly." : "Inscriptions appear as blocks are indexed."}</Empty>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <th>Inscription</th>
                  <th>Content</th>
                  <th className="text-right">Size</th>
                  <th className="hidden md:table-cell">Protocol</th>
                  <th className="hidden lg:table-cell">First output</th>
                  <th className="text-right">Block</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link href={`/ordinals/${i.id}`} className="hover:text-bronze">
                        <Mono>{short(i.id, 8)}</Mono>
                      </Link>
                      {i.number !== null && <span className="ml-2 text-xs text-stone">#{fmtInt(i.number)}</span>}
                    </td>
                    <td><Mono className="text-ink-2">{i.contentType ?? "undeclared"}</Mono>{i.delegate && <Tag tone="muted" className="ml-2">delegate</Tag>}{i.parents.length > 0 && <Tag tone="muted" className="ml-2">child</Tag>}</td>
                    <td className="tnum text-right text-ink-2">{fmtBytes(i.contentLength)}</td>
                    <td className="hidden md:table-cell">{i.protocol ? <Tag tone="bronze">{i.protocol}{i.protocolOp ? ` ${i.protocolOp}` : ""}{i.protocolTick ? ` ${i.protocolTick}` : ""}</Tag> : i.metaprotocol ? <Mono className="text-stone">{i.metaprotocol}</Mono> : <span className="text-stone-2">—</span>}</td>
                    <td className="hidden lg:table-cell">{i.initialAddress ? <TextLink href={`/network/address/${i.initialAddress}`}><Mono>{short(i.initialAddress, 6)}</Mono></TextLink> : <span className="text-stone-2">—</span>}</td>
                    <td className="tnum text-right"><TextLink href={`/network/block/${i.blockHeight}`}>{fmtInt(i.blockHeight)}</TextLink><div className="text-[11px] text-stone">{timeAgo(i.time)}</div></td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-6 flex justify-between text-sm">
              {before ? <Link href={`/ordinals?${new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]))}`} className="text-ink-2 hover:text-ink">← Latest</Link> : <span />}
              {nextHref && <Link href={nextHref} className="text-ink-2 hover:text-ink">Older →</Link>}
            </div>
          </>
        )}
      </Section>
    </Page>
  );
}
