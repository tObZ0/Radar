"use client";
import Link from "next/link";
import { ArrowRight, Plus, ShieldCheck, Layers, Lock } from "lucide-react";
import { Button, Card, DemoTag, Stat } from "@/components/ui";
import { DemoBanner, LaunchBrowser, ProjectCard } from "@/components/launches";
import { useProjects } from "@/lib/projects";
import { QUOTE_ASSETS } from "@/lib/assets";
import { fmt } from "@/lib/format";

export default function Home() {
  const { projects, demo, loading, now, error } = useProjects();
  const featured = projects.filter((p) => p.featured).slice(0, 3);
  const live = projects.filter((p) => p.status === "live");
  const raised = projects.filter((p) => p.status !== "failed" && p.status !== "cancelled").reduce((a, p) => a + p.raised, 0);
  const contributors = projects.reduce((a, p) => a + p.contributors, 0);

  return (
    <div className="space-y-12 pb-8">
      <section className="relative -mx-4 overflow-hidden border-b border-line px-4 pb-10 pt-12 sm:-mx-6 sm:px-6 sm:pt-16">
        <div className="grid-bg pointer-events-none absolute inset-0" />
        <div className="relative grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-end">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
              <span className="size-1.5 rounded-full bg-lime" />Built for the Elysium network · HYPE-native
            </div>
            <h1 className="text-4xl font-semibold tracking-[-0.03em] sm:text-[56px] sm:leading-[1.02]">Token Launchpad</h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Discover, participate in and launch the next generation of Elysium ecosystem projects.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/create"><Button variant="primary" size="lg"><Plus className="size-4" />Create Launch</Button></Link>
              <Link href="/explore"><Button size="lg">Explore launches<ArrowRight className="size-4" /></Button></Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
              <span className="flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-lime" />Non-custodial sale contracts</span>
              <span className="flex items-center gap-1.5"><Lock className="size-3.5 text-lime" />Enforced liquidity locks</span>
              <span className="flex items-center gap-1.5"><Layers className="size-3.5 text-lime" />Multi-asset quote pairs</span>
            </div>
          </div>
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs uppercase tracking-[0.08em] text-faint">Launchpad overview</span>
              {demo && <DemoTag />}
            </div>
            <div className="grid grid-cols-2 gap-5">
              <Stat label="Total raised" value={`${fmt(raised)} HYPE eq.`} />
              <Stat label="Active sales" value={live.length} />
              <Stat label="Projects" value={projects.length} />
              <Stat label="Contributors" value={fmt(contributors, 0)} />
            </div>
            <div className="mt-5 border-t border-line pt-4">
              <div className="mb-2 text-xs text-faint">Quote assets</div>
              <div className="flex flex-wrap gap-1.5">
                {QUOTE_ASSETS.map((a) => (
                  <span key={a.symbol} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-1 text-xs">
                    <span className={a.status === "verified" ? "size-1.5 rounded-full bg-lime" : "size-1.5 rounded-full bg-faint"} />
                    {a.symbol}
                  </span>
                ))}
              </div>
              <Link href="/learn#assets" className="mt-2 inline-block text-xs text-muted hover:text-lime">Verification status →</Link>
            </div>
          </Card>
        </div>
      </section>

      {demo && <DemoBanner />}
      {error && <Card className="border-danger/30 p-4 text-sm text-danger">Could not read launches from chain: {error}</Card>}

      {featured.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="text-lg font-medium tracking-tight">Featured</h2>
              <p className="mt-0.5 text-sm text-muted">Curated launches selected by the review committee.</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{featured.map((p) => <ProjectCard key={p.id} p={p} now={now} />)}</div>
        </section>
      )}

      <LaunchBrowser projects={projects} now={now} loading={loading} title="All launches" />

      <Card className="relative overflow-hidden p-6 sm:p-8">
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.08em] text-lime"><Layers className="size-3.5" />Elysium Index</div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">Back one launch, own a piece of all of them.</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">Every launch sends 1% of its supply to a community vault. Backers of Index launches earn shares they can redeem anytime for a slice of every token inside.</p>
          </div>
          <Link href="/elysium-index"><Button variant="primary" size="lg">Explore the Index<ArrowRight className="size-4" /></Button></Link>
        </div>
      </Card>

      <section className="grid gap-3 md:grid-cols-3">
        {[
          ["01", "Configure", "Define token supply, allocations, sale terms, vesting and the quote asset your pool will pair against."],
          ["02", "Raise", "Contributors join through a non-custodial sale contract built on OpenZeppelin primitives. Soft cap missed? Everyone is refunded automatically."],
          ["03", "List & lock", "On finalize, liquidity is seeded and LP is time-locked on-chain. Buyers claim per the vesting schedule."],
        ].map(([n, t, b]) => (
          <Card key={n} className="p-5">
            <div className="num text-xs text-lime">{n}</div>
            <div className="mt-2 font-medium">{t}</div>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{b}</p>
          </Card>
        ))}
      </section>
    </div>
  );
}
