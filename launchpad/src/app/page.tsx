"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Knot } from "@/components/knot";
import { PermitDemo, useSample } from "@/components/permit-demo";
import { PermitFlow } from "@/components/permit-flow";
import { api, useConfig } from "@/components/providers";
import { Empty, QueryState, Tabs, TokenGrid } from "@/components/ui";
import { KIND_LABEL } from "@/lib/brand";
import { amount, pct } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";
import { LIMITS } from "@/lib/validation";

type List = { items: TokenSummary[]; more: boolean };
const FILTERS = [["all", "All"], ["soon", "Graduating soon"], ["graduated", "Graduated"], ["taxfree", "Tax-free"], ["taxed", "Taxed"], ["fair", "Fair Launch"]] as const;
const SORTS = [["volume", "24h volume"], ["mcap", "Market cap"], ["newest", "Newest"], ["progress", "Curve progress"]] as const;
const WRAP = "mx-auto max-w-[1320px] px-5 sm:px-8";
const TITLE = "display text-[34px] sm:text-[48px] lg:text-[58px]";

export default function Home() { return <><Hero /><Spotlight /><Signature /><Types /><Projects /><Questions /><Start /></>; }

function Hero() {
  const sample = useSample();
  const [tied, setTied] = useState(true);
  return (
    <section className="on-cobalt bg-page text-ink relative overflow-hidden">
      <div className={`${WRAP} relative z-10 lg:min-h-[min(820px,calc(100svh-90px))] grid lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[1fr_auto] gap-x-12 pt-10 pb-10 lg:pb-14`}>
        <div className="lg:col-span-2 lg:self-center lg:pb-10">
          <h1 className="display text-[clamp(44px,7.4vw,112px)] !leading-[.93]">Launch<br />terms, tied<br />for good</h1>
        </div>
        <div className="max-lg:mt-6 lg:self-end">
          <p className="text-[17px] sm:text-[19px] leading-snug max-w-[31em]">Launch a token on X Layer with terms nobody can rewrite. A post-quantum signature covers every one of them, and the launch only goes through if it matches.</p>
          <div className="flex flex-wrap gap-3 mt-6"><Link href="/create" className="btn btn-primary btn-big">Create a launch</Link><Link href="#projects" className="btn btn-quiet btn-big">Explore projects</Link></div>
        </div>
        <div className="max-lg:mt-[min(88vw,420px)] lg:self-end border-t border-edge pt-5"><PermitDemo onCheck={setTied} /></div>
      </div>
      {sample.data && <Knot signature={sample.data.signature} tied={tied} className="absolute left-0 w-full max-lg:h-[min(96vw,460px)] max-lg:bottom-[165px] lg:inset-0 lg:h-full" />}
    </section>
  );
}

const FILLS = ["#d8ff3e", "#b9b3ff", "#ff8468", "#6ff0c4"];
function Spotlight() {
  const near = useQuery({ queryKey: ["tokens", "spotlight"], queryFn: () => api<{ progress: TokenSummary[] }>("/api/leaderboards"), refetchInterval: 20_000 });
  const spot = near.data?.progress.filter((t) => t.progressBps > 0).slice(0, 4) ?? [];
  const face = (t: TokenSummary) => (
    <span className="absolute inset-x-0 bottom-0 p-5 lg:p-6 flex flex-col"><span className="display text-[44px] lg:text-[60px] !leading-none">{Math.floor(t.progressBps / 100)}%</span><span className="font-medium text-[18px] mt-3 truncate">{t.name}</span><span className="text-[14px]">{KIND_LABEL[t.kind]}, {amount(t.marketCap)} {t.quote} market cap</span></span>
  );
  return (
    <section aria-labelledby="spot" className={`${WRAP} py-16 lg:py-24`}>
      <div className="grid lg:grid-cols-2 gap-x-12 gap-y-3 items-end mb-8 lg:mb-12"><h2 id="spot" className={TITLE}>Graduation Spotlight</h2><p className="text-soft text-[17px] max-w-[32em]">The launches closest to selling out. When one fills up, its trading pool opens and the liquidity is burned.</p></div>
      <QueryState q={near} rows={3}>
        {spot.length === 0 ? <Empty title="No launches are selling yet" /> : (
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
            {spot.map((t, i) => (
              <li key={t.address}><Link href={`/token/${t.address}`} aria-label={`${t.name}, ${pct(t.progressBps)} sold`} className="group relative block h-[230px] sm:h-[320px] lg:h-[440px] rounded-[18px] overflow-hidden bg-sunken">
                {face(t)}
                {/* The same words in a dark ink, visible only where the colour has risen behind them. */}
                <span aria-hidden className="absolute inset-x-0 bottom-0 overflow-hidden text-void transition-[filter] group-hover:brightness-110" style={{ height: `${t.progressBps / 100}%`, background: FILLS[i] }}>{face(t)}</span>
              </Link></li>
            ))}
          </ol>
        )}
      </QueryState>
    </section>
  );
}

function Signature() {
  const cfg = useConfig();
  const { data: s } = useSample();
  const rows = s ? [["Project", s.terms.name], ["Ticker", s.terms.symbol], ["Launch type", Object.values(KIND_LABEL)[s.terms.kind] ?? ""], ["Buy tax", `${s.terms.buyTaxBps / 100}%`], ["Sell tax", `${s.terms.sellTaxBps / 100}%`], ["Creator", `${s.terms.creator.slice(0, 6)}…${s.terms.creator.slice(-4)}`]] : [];
  return (
    <section aria-labelledby="flow" id="how" className="on-pale bg-page text-ink scroll-mt-14">
      <div className={`${WRAP} py-16 lg:py-24`}>
        <h2 id="flow" className={`${TITLE} max-w-[15em]`}>These terms, this signature, nothing else</h2>
        <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-x-16 gap-y-8 mt-10 lg:mt-14">
          <div>
            <p className="text-[17px] max-w-[30em]">Before a token exists, the platform signs its exact settings with ML-DSA-65, the post-quantum standard in NIST FIPS 204. Here is a sample, and the signature that covers it.</p>
            <dl className="mt-7 text-[16px]">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-2.5 border-t border-line"><dt className="text-soft">{k}</dt><dd className="font-medium text-right break-words min-w-0">{v}</dd></div>)}</dl>
          </div>
          <figure className="min-w-0">
            <div aria-hidden className="font-mono text-[9px] sm:text-[10px] leading-[1.35] break-all text-[#2a1fff] h-[300px] lg:h-[430px] overflow-hidden [mask-image:linear-gradient(#000_70%,transparent)]">{s?.signature.slice(2)}</div>
            <figcaption className="text-soft text-[14px] mt-3">The start of a 3,309-byte signature. Change one term and it stops matching.</figcaption>
          </figure>
        </div>
        <div className="mt-14 lg:mt-20"><PermitFlow config={cfg} /></div>
      </div>
    </section>
  );
}

const line = { fill: "none", strokeWidth: 3, strokeLinecap: "round" as const };
const RISE = "M10 168C120 162 210 130 290 16";
const TYPES = [
  { kind: "taxfree", bg: "#2a1fff", ink: "#f4f3ff", text: "80% of supply sells on a curve that ends at 16 times its starting price. The other 20% goes to the pool. No tax, ever.", art: <><path d={`${RISE}V180H10Z`} fill="#4a40ff" /><path d={RISE} {...line} stroke="#d8ff3e" /><circle cx="290" cy="16" r="8" fill="#d8ff3e" /></> },
  { kind: "taxed", bg: "#ff8468", ink: "#1c0a2b", text: "The same curve. After graduation, pool trades pay a 1% to 5% tax, and 90% of it goes to holders.", art: <><path d={RISE} {...line} stroke="#1c0a2b" />{[[60, 5], [105, 7], [150, 9], [195, 11], [240, 13]].map(([x, r], i) => <circle key={x} cx={x} cy={172 - r} r={r} fill={i % 2 ? "#fff0ea" : "#1c0a2b"} />)}<circle cx="290" cy="16" r="8" fill="#1c0a2b" /></> },
  { kind: "fair", bg: "#6ff0c4", ink: "#06281f", text: "1,000 equal shares at one fixed price for half the supply. The other half goes to the pool. Limit shares per wallet if you like.", art: <>{Array.from({ length: 60 }, (_, i) => <rect key={i} x={10 + (i % 12) * 23.6} y={62 + Math.floor(i / 12) * 23.6} width="19" height="19" rx="4" fill={i < 41 ? "#06281f" : "#3cc79b"} />)}</> },
] as const;
function Types() {
  return (
    <section aria-labelledby="types" className={`${WRAP} py-16 lg:py-24`}>
      <h2 id="types" className={TITLE}>Three ways to launch</h2>
      <div className="grid lg:grid-cols-3 gap-4 mt-8 lg:mt-12">
        {TYPES.map((t) => (
          <Link key={t.kind} href={`/create?type=${t.kind}`} className="group rounded-[18px] p-6 lg:p-7 flex flex-col" style={{ background: t.bg, color: t.ink }}>
            <svg viewBox="0 0 300 184" className="w-full max-w-[420px]" aria-hidden>{t.art}</svg>
            <h3 className="display text-[28px] mt-7">{KIND_LABEL[t.kind]}</h3>
            <p className="text-[16px] mt-2 mb-6">{t.text}</p>
            <span className="mt-auto font-medium underline underline-offset-4 decoration-1 group-hover:decoration-[3px]">Start a {KIND_LABEL[t.kind]}{t.kind === "fair" ? "" : " launch"}</span>
          </Link>
        ))}
      </div>
      <p className="text-soft text-[16px] mt-6">Every type has a fixed supply of 1 billion, no team allocation and no listing fee.</p>
    </section>
  );
}

function Projects() {
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("volume");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const grid = useQuery({ queryKey: ["tokens", "home", filter, sort], queryFn: () => api<List>(`/api/tokens?filter=${filter}&sort=${sort}&limit=8`), refetchInterval: 20_000, placeholderData: keepPreviousData });
  return (
    <section aria-labelledby="projects" className={`${WRAP} pb-16 lg:pb-24`}>
      <h2 id="projects" className={`${TITLE} scroll-mt-20`}>Projects on the curve and beyond</h2>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-7 mb-5">
        <Tabs label="Filter projects" value={filter} onChange={setFilter} items={FILTERS} />
        <label className="flex items-center gap-2 text-[14px]"><span className="text-soft shrink-0">Sort by</span><select className="field !w-auto" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>{SORTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <QueryState q={grid} rows={4}>
        {grid.data?.items.length ? <TokenGrid items={grid.data.items} /> : filter === "all" ? <Empty title="No projects have launched yet"><Link href="/create" className="link">Create the first launch</Link></Empty> : <Empty title="No projects match this filter" />}
      </QueryState>
      {grid.data?.more && <div className="mt-8"><Link href={`/discover?sort=${sort}${filter === "all" ? "" : `&filter=${filter}`}`} className="btn btn-quiet btn-big">See all projects</Link></div>}
    </section>
  );
}

const FAQ = [
  ["What does post-quantum protect here?", "The launch terms. A future quantum computer should not be able to forge the permit that fixes them. Your wallet transactions still use ordinary X Layer signatures."],
  ["What happens when a launch sells out?", "It graduates. The money raised and the reserved tokens go into a Uniswap V2 pool, and the liquidity tokens are burned so nobody can withdraw them."],
  ["What does it cost?", "There is no listing fee. Trades before graduation pay a 1% fee, and 0.30% of each trade goes to the project's creator. On a live network you also pay network gas."],
  ["Can a creator change the tax later?", "No. Buy and sell tax are part of the signed terms and are fixed when the token is created."],
  ["Does a valid permit mean a token is safe?", "No. It shows the token was created with the terms you see. It says nothing about the project or its price, and tokens can lose all their value."],
];
function Questions() {
  return (
    <section aria-labelledby="faq" className="border-t border-line">
      <div className={`${WRAP} py-16 lg:py-24 grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-x-16 gap-y-8`}>
        <h2 id="faq" className={TITLE}>Before you launch</h2>
        <div>{FAQ.map(([q, a], i) => <details key={q} open={i === 0} className="group border-b border-line py-4"><summary className="flex justify-between gap-6 items-center text-[18px] sm:text-[20px] font-medium cursor-pointer list-none [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="text-accent text-[24px] leading-none transition-transform group-open:rotate-45">+</span></summary><p className="text-soft text-[16px] mt-2 max-w-[38em]">{a}</p></details>)}</div>
      </div>
    </section>
  );
}

function Start() {
  const router = useRouter();
  const [idea, setIdea] = useState("");
  return (
    <section aria-labelledby="start" className="on-lime bg-page text-ink">
      <div className={`${WRAP} py-16 lg:py-24`}>
        <h2 id="start" className="display text-[clamp(38px,6.6vw,96px)] !leading-[.95]">What are you building?</h2>
        <form className="mt-8 lg:mt-12 flex flex-col sm:flex-row gap-3 max-w-[860px]" onSubmit={(e) => { e.preventDefault(); router.push(idea.trim() ? `/create?idea=${encodeURIComponent(idea.trim())}` : "/create"); }}>
          <label className="flex-1"><span className="sr-only">Your project</span><input className="field !min-h-[52px] !text-[17px] !px-4" maxLength={Math.min(300, LIMITS.aiMessage)} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Shared batteries for small fishing ports" /></label>
          <button className="btn btn-primary btn-big !min-h-[52px]">Draft my launch</button>
        </form>
        <p className="mt-4 text-[16px]">The launch assistant suggests a name, ticker, type and tax. You edit everything before it is signed.</p>
      </div>
    </section>
  );
}
