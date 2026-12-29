import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Dot, ExampleTag, PixelTag, Ticker, Trait } from "@/components/bits";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icons";
import { PixelSprite } from "@/components/sprite";
import { ReportButton } from "@/components/report-button";
import { TokenChat } from "@/components/token-chat";
import { ponsTokenUrl, shortAddress } from "@/lib/config";
import { aiEnabled } from "@/lib/server/ai";
import { getMessages, getToken } from "@/lib/server/repo";
import { readSession } from "@/lib/server/session";
import { mainColor } from "@/lib/sprite-gen";

type Props = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string) => getToken(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const token = await load((await params).slug);
  if (!token) return { title: "Token not found" };
  const images = [{ url: `/api/tokens/${token.slug}/card`, width: 1200, height: 630, alt: `${token.name}, a token with its own pixel agent` }];
  return { title: `${token.name} ($${token.ticker})`, description: token.tagline, openGraph: { title: `${token.name} ($${token.ticker})`, description: token.tagline, images }, twitter: { card: "summary_large_image", images } };
}

export default async function TokenPage({ params }: Props) {
  const token = await load((await params).slug);
  if (!token) notFound();
  const session = await readSession();
  const history = session ? await getMessages({ tokenId: token.id, sessionId: session }) : [];
  const { sprite } = token;
  const demo = !aiEnabled();
  const about = [
    ["Created by", "Sprylo host, from the creator's idea"],
    ["Personality", token.personality],
    ["Avatar", token.avatarSource === "image" ? "Pixel art, generated for this token" : "Pixel art, drawn by Sprylo"],
    ...(token.owner ? [["Listed by", `${shortAddress(token.owner)}, the wallet that launched it`]] : []),
  ];
  return (
    <div className="mx-auto max-w-[1392px] px-4 pt-6 sm:px-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted"><Link href="/explore" className="hover:underline">Explore</Link><span className="mx-2">/</span><span aria-current="page" className="font-medium text-ink">{token.name}</span></nav>
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <div className="flex min-w-0 flex-col gap-4.5">
          <article className="card overflow-hidden shadow-card">
            <div className="relative grid h-[270px] place-items-center sm:h-[330px]" style={{ background: `radial-gradient(circle at 50% 45%, ${sprite.bg}, color-mix(in oklab, ${sprite.bg} 88%, ${mainColor(sprite)}))` }}>
              <span className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-medium"><Dot className={demo ? "bg-violet" : undefined} /> Pixel agent {demo ? "preview" : "online"}</span>
              <PixelTag className="absolute right-4 top-4 px-2.5 py-1">Pixel agent</PixelTag>
              <div className="relative mt-6 motion-safe:animate-bob">
                <PixelSprite sprite={sprite} label={`Pixel avatar of ${token.name}`} className="size-[190px] sm:size-[230px]" />
                <a href="#chat" className="absolute left-[104%] top-1 hidden whitespace-nowrap rounded-2xl rounded-bl-[4px] bg-white px-3.5 py-2 text-sm font-medium shadow-float sm:block">Ask me anything ✦</a>
              </div>
              {[["bg-lime", "16%", "22%"], ["bg-violet", "20%", "82%"], ["bg-violet", "86%", "47%"], ["bg-ink/25", "80%", "85%"]].map(([c, left, top]) => <span key={left} aria-hidden className={`absolute size-2.5 rounded-[2px] ${c}`} style={{ left, top }} />)}
            </div>
            <div className="flex flex-col gap-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-3"><h1 className="text-[34px] font-semibold leading-tight tracking-[-0.035em] [overflow-wrap:anywhere] sm:text-[38px]">{token.name}</h1><Ticker className="text-sm">{token.ticker}</Ticker>{token.isExample && <ExampleTag />}</div>
                {token.isExample
                  ? <Link href="/create" className="btn btn-dark px-5 py-2.5 text-[15px]">Make your own <Icon name="arrow" size={16} /></Link>
                  : <a href={ponsTokenUrl(token.address)} target="_blank" rel="noopener noreferrer" className="btn btn-dark px-5 py-2.5 text-[15px]">View on Pons <Icon name="out" size={16} /></a>}
              </div>
              <p className="max-w-[640px] text-base leading-[25px] text-body [overflow-wrap:anywhere]">{token.story}</p>
              {token.isExample && <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm leading-5 text-amber-900">This is an example token. It was never launched, and its address is a placeholder. Don&apos;t send anything to it.</p>}
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <div className="rounded-[18px] border border-line bg-[#fbfbfd] px-4 py-3">
                  <p className="label">{token.isExample ? "Placeholder address" : "Contract address on Pons"}</p>
                  <div className="mt-1 flex items-center justify-between gap-2"><code className="font-mono text-[13px] [overflow-wrap:anywhere]">{token.address}</code><CopyButton text={token.address} label="Copy the full address" /></div>
                </div>
                <div className="rounded-[18px] border border-line bg-[#fbfbfd] px-4 py-3">
                  <p className="label">{token.isExample ? "Status" : "Launched on"}</p>
                  <p className="mt-2 text-[15px] font-semibold">{token.isExample ? "Example, not launched" : "Pons · Robinhood Chain"}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">{token.traits.map((t) => <Trait key={t}>{t}</Trait>)}<span className="rounded-full bg-mist px-2.5 py-1 text-[13px] font-medium text-body">Designed with Sprylo</span></div>
            </div>
          </article>
          <section aria-labelledby="about" className="card px-5 py-4">
            <h2 id="about" className="pb-3 font-semibold">About this agent</h2>
            <dl>{about.map(([k, v]) => <div key={k} className="flex justify-between gap-6 border-t border-line py-2.5 text-[15px]"><dt className="shrink-0 text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>
          </section>
          {!token.isExample && <ReportButton slug={token.slug} name={token.name} />}
        </div>
        <div className="min-w-0 lg:sticky lg:top-[92px]"><TokenChat token={{ slug: token.slug, name: token.name, greeting: token.greeting, suggestions: token.suggestions, sprite }} history={history} demo={demo} /></div>
      </div>
    </div>
  );
}
