"use client";
import { use, useMemo } from "react";
import Link from "next/link";
import { usePublicClient } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { isAddress, formatUnits, parseAbiItem, type Address, type PublicClient } from "viem";
import { ArrowLeft, ExternalLink, AlertTriangle, Copy, Lock } from "lucide-react";
import { Badge, Button, Card, CardHeader, DemoTag, Empty, Skeleton, Stat, TokenMark } from "@/components/ui";
import { ParticipatePanel } from "@/components/participate";
import { AreaSeries, Donut } from "@/components/charts";
import { StatusBadge } from "@/components/launches";
import { useToast } from "@/components/toast";
import { DEMO_NOW, DEMO_PROJECTS, demoRaiseCurve, demoTrades } from "@/lib/demo";
import { readSale } from "@/lib/live";
import { AUDITED, AUDIT_REPORT_URL, LAUNCH_FACTORY, LIVE } from "@/lib/contracts";
import { LAUNCH_CHAIN, explorerAddr } from "@/lib/chains";
import { dateTime, fmt, short } from "@/lib/format";
import type { Project } from "@/lib/types";

function useProject(id: string) {
  const client = usePublicClient({ chainId: LAUNCH_CHAIN.id });
  const demo = DEMO_PROJECTS.find((p) => p.id === id);
  const live = LIVE && isAddress(id);
  const q = useQuery({
    queryKey: ["sale", id],
    enabled: Boolean(live && client),
    refetchInterval: 15_000,
    queryFn: async () => {
      const c = client as PublicClient;
      const token = (await c.readContract({ address: id as Address, abi: [parseAbiItem("function token() view returns (address)")], functionName: "token" })) as Address;
      const creator = (await c.readContract({ address: id as Address, abi: [parseAbiItem("function creator() view returns (address)")], functionName: "creator" })) as Address;
      const p = await readSale(c, id as Address, token, creator);
      let trades: { t: number; amount: number; address: string; hash?: string }[] = [];
      try {
        const logs = await c.getLogs({ address: id as Address, event: parseAbiItem("event Contributed(address indexed user, uint256 amount)"), fromBlock: "earliest" });
        const blocks = new Map<bigint, number>();
        for (const l of logs.slice(-50)) if (!blocks.has(l.blockNumber)) blocks.set(l.blockNumber, Number((await c.getBlock({ blockNumber: l.blockNumber })).timestamp) * 1000);
        trades = logs.slice(-50).map((l) => ({ t: blocks.get(l.blockNumber)!, amount: Number(formatUnits(l.args.amount!, p.quoteDecimals)), address: l.args.user!, hash: l.transactionHash })).reverse();
      } catch { /* RPC may not support wide log ranges */ }
      return { p, trades };
    },
  });
  if (demo && !LIVE) return { p: demo, trades: demoTrades(demo), curve: demoRaiseCurve(demo), loading: false, now: DEMO_NOW };
  if (!live) return { p: undefined, trades: [], curve: [], loading: false, now: Date.now() };
  const trades = q.data?.trades ?? [];
  let acc = 0;
  const curve = [...trades].reverse().map((t) => ({ t: t.t, raised: (acc += t.amount) }));
  return { p: q.data?.p, trades, curve, loading: q.isLoading, now: Date.now(), error: q.error };
}

export default function LaunchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { p, trades, curve, loading, now } = useProject(id);
  const toast = useToast();

  const vesting = useMemo(() => {
    if (!p) return [];
    const pts = 24;
    return Array.from({ length: pts + 1 }, (_, i) => {
      const t = p.end + ((p.vestDays || 1) * 86_400_000 * i) / pts;
      const v = p.tgeBps / 10_000 + (1 - p.tgeBps / 10_000) * (p.vestDays ? i / pts : 1);
      return { t, unlocked: Math.round(v * 1000) / 10 };
    });
  }, [p]);

  if (loading) return <div className="space-y-4 py-10"><Skeleton className="h-16 w-80" /><Skeleton className="h-[420px]" /></div>;
  if (!p) return (
    <div className="py-16"><Card><Empty icon={<AlertTriangle className="size-5" />} title="Launch not found"
      body={LIVE ? "No sale contract exists at this address on the launch network." : "This project does not exist. Demo mode only lists sample projects."}
      action={<Link href="/explore"><Button>Back to Explore</Button></Link>} /></Card></div>
  );

  const copy = (v: string) => { navigator.clipboard.writeText(v); toast.push({ kind: "success", title: "Copied to clipboard", body: v }); };
  const demo = p.source === "demo";

  return (
    <div className="py-8">
      <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />All launches</Link>

      <div className="mt-5 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <TokenMark symbol={p.symbol} hue={p.hue} size={56} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
              <StatusBadge p={p} />
              {p.saleType === "private" && <Badge><Lock className="size-3" />Private</Badge>}
              {p.index?.eligible && <Link href="/elysium-index"><Badge tone="lime">Elysium Index</Badge></Link>}
              {demo && <DemoTag />}
            </div>
            <p className="mt-1 text-sm text-muted"><span className="num text-fg/80">${p.symbol}</span> · {p.symbol}/{p.quote} · {p.tagline}</p>
          </div>
        </div>
        {p.links.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {p.links.map((l) => <a key={l.label} href={l.url} target="_blank" rel="noreferrer"><Button size="sm">{l.label}<ExternalLink className="size-3" /></Button></a>)}
          </div>
        )}
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Fundraising progress" sub={demo ? "Sample contribution curve" : "Cumulative contributions from on-chain events"} right={demo && <DemoTag />} />
            <div className="p-4">
              {curve.length ? <AreaSeries data={curve} x="t" y="raised" name="Raised" unit={p.quote} height={260} />
                : <Empty title={p.status === "upcoming" ? "Sale has not started" : "No contributions yet"} body={p.status === "upcoming" ? `Opens ${dateTime(p.start)}` : undefined} />}
            </div>
          </Card>

          {p.index && (
            <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-medium">Elysium Index</div>
                <p className="mt-1 text-sm text-muted">
                  {(p.index.share * 100).toFixed(1)}% of ${p.symbol} supply goes to the community vault when this sale finalizes.
                  {p.index.eligible ? ` Backers earn ${fmt(p.index.shares, 0)} Index shares, split by contribution.` : " This launch is not Index-eligible, so backers do not earn shares."}
                </p>
              </div>
              <Link href="/elysium-index"><Button size="sm">How it works</Button></Link>
            </Card>
          )}

          <Card>
            <CardHeader title="Overview" />
            <div className="p-5 text-sm leading-relaxed text-muted">{p.description}</div>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader title="Tokenomics" sub={`Total supply ${fmt(p.totalSupply, 0)} ${p.symbol}`} />
              <div className="p-5"><Donut data={p.allocation} size={150} /></div>
            </Card>
            <Card>
              <CardHeader title="Sale information" />
              <div className="grid grid-cols-2 gap-5 p-5">
                <Stat label="Sale type" value={p.saleType === "private" ? "Private (whitelist)" : "Public"} />
                <Stat label="Quote asset" value={p.quote} />
                <Stat label="Token price" value={`${fmt(p.price)} ${p.quote}`} />
                <Stat label="Tokens for sale" value={fmt(p.hardCap / p.price)} />
                <Stat label="Soft cap" value={`${fmt(p.softCap)} ${p.quote}`} />
                <Stat label="Hard cap" value={`${fmt(p.hardCap)} ${p.quote}`} />
                <Stat label="Opens" value={dateTime(p.start)} />
                <Stat label="Closes" value={dateTime(p.end)} />
              </div>
            </Card>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader title="Vesting schedule" sub={`${p.tgeBps / 100}% at TGE${p.vestDays ? `, ${p.vestDays} days linear` : ""}`} />
              <div className="p-4"><AreaSeries data={vesting} x="t" y="unlocked" name="Unlocked" unit="%" height={180} color="#7ab6ff" /></div>
            </Card>
            <Card>
              <CardHeader title="Liquidity" />
              <div className="grid grid-cols-2 gap-5 p-5">
                <Stat label="Pair" value={`${p.symbol} / ${p.quote}`} />
                <Stat label="Liquidity share" value={`${p.liquidityBps / 100}% of net raise`} />
                <Stat label="LP lock" value={`${p.lpLockDays} days`} sub="Held by LiquidityLocker" />
                <Stat label="Listing price" value={`${fmt(p.price)} ${p.quote}`} sub="Equal to sale price" />
                {p.perf && <>
                  <Stat label="Pool liquidity" value={`${fmt(p.perf.liquidity)} ${p.quote}`} />
                  <Stat label="24h volume" value={`${fmt(p.perf.volume24h)} ${p.quote}`} />
                </>}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader title="Contracts" />
            <div className="divide-y divide-line text-sm">
              {([["Token", p.tokenAddress], ["Sale", p.saleAddress], ["Creator", p.creator], ["Factory", LAUNCH_FACTORY]] as const).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="text-muted">{k}</span>
                  {v ? (
                    <span className="flex items-center gap-2">
                      <span className="num">{short(v)}</span>
                      <button onClick={() => copy(v)} className="text-faint hover:text-fg" aria-label={`Copy ${k} address`}><Copy className="size-3.5" /></button>
                      {explorerAddr(v) && <a href={explorerAddr(v)} target="_blank" rel="noreferrer" className="text-faint hover:text-fg"><ExternalLink className="size-3.5" /></a>}
                    </span>
                  ) : <span className="text-faint">{demo ? "Not deployed (demo)" : "—"}</span>}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Transactions" sub={demo ? "Sample contributions" : "Latest Contributed events"} right={demo && <DemoTag />} />
            {trades.length === 0 ? <Empty title="No transactions yet" /> : (
              <div className="scroll-thin max-h-[360px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-surface"><tr className="text-left text-[11px] uppercase tracking-[0.08em] text-faint">
                    <th className="px-5 py-2.5 font-medium">Time</th><th className="px-5 py-2.5 font-medium">Wallet</th><th className="px-5 py-2.5 text-right font-medium">Amount</th><th className="px-5 py-2.5 text-right font-medium">Tokens</th>
                  </tr></thead>
                  <tbody>
                    {trades.map((t, i) => (
                      <tr key={i} className="border-t border-line/70">
                        <td className="px-5 py-2.5 text-xs text-muted">{dateTime(t.t)}</td>
                        <td className="num px-5 py-2.5">{short(t.address)}</td>
                        <td className="num px-5 py-2.5 text-right">{fmt(t.amount)} {p.quote}</td>
                        <td className="num px-5 py-2.5 text-right text-muted">{fmt(t.amount / p.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {p.team.length > 0 && (
            <Card>
              <CardHeader title="Team" sub={demo ? "Placeholder team for demo listing" : undefined} />
              <div className="grid gap-3 p-5 sm:grid-cols-3">
                {p.team.map((m) => (
                  <div key={m.role} className="flex items-center gap-3 rounded-lg border border-line p-3">
                    <div className="grid size-9 place-items-center rounded-full bg-surface-3 text-xs text-muted">{m.name.split(" ").map((x) => x[0]).join("")}</div>
                    <div><div className="text-sm">{m.name}</div><div className="text-xs text-muted">{m.role}</div></div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="border-warn/20">
            <CardHeader title="Risk disclosures" />
            <ul className="list-disc space-y-1.5 py-4 pl-9 pr-5 text-sm leading-relaxed text-muted">
              <li>Token sales are high risk. You may lose the entire amount you contribute.</li>
              <li>{AUDITED ? <>Contracts were independently audited (<a className="text-fg underline" href={AUDIT_REPORT_URL} target="_blank" rel="noreferrer">report</a>); smart contracts still carry residual risk.</> : "Launchpad contracts have NOT been independently audited. Platform hard-cap limits reduce, but do not remove, the risk of loss."}</li>
              <li>Listing on the launchpad is not an endorsement. Do your own research on the team and token.</li>
              <li>Liquidity locks protect the seeded pool but do not prevent price declines or creator sell pressure after vesting.</li>
              <li>Quote assets bridged from other networks carry additional bridge and depeg risk.</li>
            </ul>
          </Card>
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <ParticipatePanel p={p} now={now} />
        </div>
      </div>
    </div>
  );
}
