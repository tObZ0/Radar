import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { inscriptionDetail } from "@/lib/server/queries";
import { Page, PageHeader, Section, Panel, KV, Tag, DataBadge, Mono, TextLink, Notice } from "@/components/ui";
import { CopyButton } from "@/components/client/misc";
import { fmtInt, fmtBytes, short, fmtDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  return { title: `Inscription ${id.slice(0, 10)}…` };
}

const SAFE_IMAGE = /^image\/(png|jpeg|gif|webp|avif)$/;

export default async function InscriptionPage({ params }: { params: Params }) {
  const { id: raw } = await params;
  const id = raw.toLowerCase();
  if (!/^[0-9a-f]{64}i\d+$/.test(id)) notFound();
  const d = await inscriptionDetail(id);
  if (!d) notFound();
  const i = d.inscription;
  const idx = d.indexer.ok ? d.indexer.value : null;
  const baseType = i.contentType?.split(";")[0]?.trim() ?? null;
  const showImage = d.hasStoredContent && !!baseType && SAFE_IMAGE.test(baseType) && !i.contentEncoding;

  return (
    <Page>
      <PageHeader
        eyebrow={idx?.number !== null && idx?.number !== undefined ? `Inscription #${fmtInt(idx.number)}` : "Inscription"}
        title={<span className="flex items-center gap-2 break-all font-mono text-[1.15rem] sm:text-[1.4rem]">{id}<CopyButton text={id} /></span>}
        lede={i.blockHeight !== null ? <>Revealed in block <TextLink href={`/network/block/${i.blockHeight}`}>{fmtInt(i.blockHeight)}</TextLink>{i.time ? `, ${fmtDateTime(i.time)}` : ""}.</> : "Reveal transaction is unconfirmed."}
        actions={d.decodedLive ? <Tag tone="muted" title="Not in Scribe's indexed window: decoded directly from the reveal transaction">decoded live from chain</Tag> : <Tag tone="moss">indexed by Scribe</Tag>}
      />

      <div className="grid gap-x-12 lg:grid-cols-[1.1fr_1fr]">
        <Section eyebrow="Envelope" title="What the reveal transaction contains">
          <KV
            rows={[
              ["Reveal tx", <TextLink key="tx" href={`/network/tx/${i.txid}`}><Mono>{short(i.txid, 10)}</Mono></TextLink>],
              ["Envelope", `input ${i.input} · index ${i.index}`],
              ["Content type", <Mono key="ct">{i.contentType ?? "undeclared"}</Mono>],
              ["Encoding", i.contentEncoding ?? "none"],
              ["Size", fmtBytes(i.contentLength)],
              ["Metaprotocol", i.metaprotocol ?? "—"],
              ["Text protocol", i.protocol ? `${i.protocol}${i.protocolOp ? ` · ${i.protocolOp}` : ""}${i.protocolTick ? ` · ${i.protocolTick}` : ""}` : "—"],
              ["Delegate", i.delegate ? <TextLink key="dl" href={`/ordinals/${i.delegate}`}><Mono>{short(i.delegate, 10)}</Mono></TextLink> : "—"],
              ["Parents", i.parents.length ? <div key="p" className="space-y-1">{i.parents.map((p) => <div key={p}><TextLink href={`/ordinals/${p}`}><Mono>{short(p, 10)}</Mono></TextLink></div>)}</div> : "—"],
              ["Pointer", i.pointer ?? "—"],
              ...("initialAddress" in i ? ([["First output", i.initialAddress ? <TextLink key="a" href={`/network/address/${i.initialAddress}`}><Mono>{short(i.initialAddress, 10)}</Mono></TextLink> : i.initialVout !== null ? `vout ${i.initialVout}` : "—"]] as [string, React.ReactNode][]) : []),
            ]}
          />
        </Section>

        <div>
          <Section eyebrow="Content" title="Preview">
            {showImage ? (
              <Panel className="flex items-center justify-center bg-sunk/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/inscriptions/${id}/content`} alt={`Inscription ${short(id, 6)}`} className="max-h-[420px] max-w-full [image-rendering:pixelated]" />
              </Panel>
            ) : i.preview ? (
              <Panel>
                <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-all font-mono text-[12.5px] leading-relaxed text-ink-2">{i.preview}</pre>
                {i.contentLength > 1024 && <div className="mt-2 text-xs text-stone">First 1 KB shown.</div>}
              </Panel>
            ) : (
              <Notice title="No inline preview">
                {i.delegate ? "This inscription delegates its content to another inscription." : i.contentLength === 0 ? "This inscription has no body." : "Scribe renders only text and common raster images, and only from content it stored. HTML, SVG and scripts are never rendered here."}
              </Notice>
            )}
          </Section>

          <Section eyebrow="Indexer" title="Number, owner, sat" actions={<DataBadge status={d.indexer.ok ? "live" : "unavailable"} source={d.indexer.ok ? d.indexer.source : undefined} reason={d.indexer.ok ? undefined : d.indexer.reason} />}>
            {idx ? (
              <KV
                rows={[
                  ["Number", idx.number !== null ? `#${fmtInt(idx.number)}` : "—"],
                  ["Current owner", idx.address ? <TextLink key="o" href={`/network/address/${idx.address}`}><Mono>{short(idx.address, 10)}</Mono></TextLink> : "—"],
                  ["Sat", idx.sat ? <Mono key="s">{idx.sat}</Mono> : "—"],
                  ["Output value", idx.outputValue !== null ? `${fmtInt(idx.outputValue)} sats` : "—"],
                ]}
              />
            ) : (
              <p className="text-sm leading-relaxed text-stone">Inscription numbers, current owners and sats require a full ordinals index. None is configured or reachable, so Scribe shows only what the reveal transaction itself proves.</p>
            )}
          </Section>
        </div>
      </div>
    </Page>
  );
}
