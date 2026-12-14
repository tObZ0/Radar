"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { ago, compact, int } from "@/lib/format";
import type { Etchings, Overview } from "@/lib/types";
import { BlockRing, RingLegend } from "../block-ring";
import { Eyebrow, Glyph, GLYPHS, GlyphRule } from "../brand";
import { FEATURES } from "./catalog";

const rise = { initial: { opacity: 0, y: 14 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-60px" }, transition: { duration: 0.6, ease: [0.2, 0.7, 0.2, 1] as const } };

export function useOverview() {
  return useQuery({ queryKey: ["overview"], queryFn: () => api<Overview>("/api/overview") });
}

export function LiveTag({ o }: { o?: Overview }) {
  if (!o?.index) return <span className="inline-flex items-center gap-2 text-xs text-faint"><span className="size-1.5 rounded-full bg-faint" />Connecting to the index…</span>;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs text-muted hairline">
      <span className="rc-live-dot size-1.5 rounded-full bg-up" />
      Live · block <span className="tnum text-ink">{int(o.index.height)}</span> · {ago(o.index.time)}
    </span>
  );
}

export function Landing() {
  const ov = useOverview();
  const o = ov.data;
  return (
    <>
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="rune-pattern fade-edges pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-14 pb-16 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}>
            <LiveTag o={o} />
            <h1 className="mt-6 text-[2.6rem] leading-[1.02] font-semibold tracking-[-0.035em] text-ink sm:text-6xl">
              Read the runes
              <br />
              <span className="text-accent">before they move.</span>
            </h1>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-muted">
              Runelens decodes every runestone in every Bitcoin block: mints, transfers, etchings and burns. It turns them into wallet intelligence, smart-money signals and live alerts. Nothing is estimated.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/dashboard" className="group inline-flex h-11 items-center gap-2 rounded-md bg-accent px-5 text-sm font-medium text-accent-ink transition-colors hover:bg-accent-strong">
                Open the dashboard <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link href="/features" className="inline-flex h-11 items-center rounded-md px-5 text-sm font-medium text-ink hairline hover:bg-surface">Tour the features</Link>
            </div>
            <div className="mt-10 flex items-center gap-4 text-faint" aria-hidden>
              {(["raidho", "uruz", "naudiz", "ehwaz", "kenaz", "ansuz", "sowilo", "tiwaz"] as const).map((g) => <Glyph key={g} name={g} className="h-4 w-3" strokeWidth={1.3} />)}
            </div>
          </motion.div>

          <motion.figure initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, delay: 0.1, ease: [0.2, 0.7, 0.2, 1] }} className="card relative mx-auto w-full max-w-[480px] p-5 sm:p-7">
            <div className="mb-1 flex items-center justify-between">
              <Eyebrow>Block ring</Eyebrow>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">last 36 blocks</span>
            </div>
            <BlockRing count={36} />
            <RingLegend className="mt-2 justify-center" />
            <figcaption className="mt-3 text-center text-[11px] leading-relaxed text-faint">Each bar is one indexed block, newest at the top. Its length is the block&apos;s rune transactions. Hover or tab through it to read a block.</figcaption>
          </motion.figure>
        </div>
      </section>

      {/* ── Live numbers ───────────────────────────────────── */}
      <section className="border-y border-line bg-surface/60">
        <div className="mx-auto max-w-6xl px-5 py-8">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            <Num label="Rune transactions" value={o?.totals.runeTxs24h} />
            <Num label="Mints" value={o?.totals.mints24h} />
            <Num label="Active wallets" value={o?.totals.activeWallets24h} />
            <Num label="New etchings" value={o?.totals.etchings24h} />
            <Num label="Runes indexed" value={o?.totals.runes} />
          </dl>
          <p className="mt-5 text-[11px] text-faint">
            {ov.isError ? "Live figures are unavailable right now; nothing is shown in their place." : o?.index ? <>Last 24 hours of indexed blocks, up to block {int(o.index.height)}. Counted from the index, not estimated.</> : "Waiting for the index…"}
          </p>
        </div>
      </section>

      {/* ── Instruments ────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 pt-24">
        <motion.div {...rise} className="max-w-2xl">
          <Eyebrow>Eight instruments</Eyebrow>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">One index. Every angle on the Runes economy.</h2>
          <p className="mt-4 text-muted">Each instrument carries a rune from the Elder Futhark, chosen for what it does.</p>
        </motion.div>
        <div className="mt-10 grid gap-px overflow-hidden rounded-[12px] bg-line sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <motion.div key={f.id} {...rise} transition={{ ...rise.transition, delay: (i % 4) * 0.06 }} className="bg-bg">
              <Link href={`/features#${f.id}`} className="group flex h-full flex-col bg-surface p-6 transition-colors hover:bg-raised">
                <div className="flex items-start justify-between">
                  <Glyph name={f.glyph} className="h-8 w-5 text-accent" strokeWidth={1.5} />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{GLYPHS[f.glyph].meaning}</span>
                </div>
                <h3 className="mt-6 font-semibold text-ink">{f.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{f.line}</p>
                <span className="mt-5 inline-flex items-center gap-1 text-xs text-faint group-hover:text-accent">Explore <ArrowRight className="size-3" /></span>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── From block to signal ───────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 pt-28">
        <motion.div {...rise} className="max-w-2xl">
          <Eyebrow>From block to signal</Eyebrow>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">Runelens reads the chain itself.</h2>
        </motion.div>
        <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-6">
          {[
            { g: "raidho" as const, n: "01", t: "Read every block", d: "Blocks come straight from Bitcoin Core or an Esplora node. Reorgs are detected by parent hash and rolled back exactly." },
            { g: "kenaz" as const, n: "02", t: "Decode every runestone", d: "A full port of the protocol rules: edicts, mint terms, name commitments, cenotaphs and burns. Ordinary BTC transfers never count as rune activity." },
            { g: "sowilo" as const, n: "03", t: "Surface the signal", d: "Balances, flows and concentration feed explicit wallet labels, smart-money rankings and alerts, each one traceable to its transactions." },
          ].map((s, i) => (
            <motion.li key={s.n} {...rise} transition={{ ...rise.transition, delay: i * 0.08 }} className="relative">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-accent">{s.n}</span>
                <span className="h-px flex-1 bg-line" />
                <Glyph name={s.g} className="h-5 w-3.5 text-muted" />
              </div>
              <h3 className="mt-5 text-lg font-semibold">{s.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.d}</p>
            </motion.li>
          ))}
        </ol>
      </section>

      {/* ── Fresh etchings ─────────────────────────────────── */}
      <section className="pt-28">
        <div className="mx-auto mb-6 flex max-w-6xl items-end justify-between gap-4 px-5">
          <div>
            <Eyebrow>Freshly etched</Eyebrow>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">New runes, as their blocks land.</h2>
          </div>
          <Link href="/etchings" className="hidden shrink-0 items-center gap-1 text-sm text-muted hover:text-accent sm:inline-flex">Etching Monitor <ArrowRight className="size-3.5" /></Link>
        </div>
        <EtchingMarquee />
      </section>

      {/* ── Principles ─────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 pt-28">
        <div className="card overflow-hidden">
          <div className="grid lg:grid-cols-[1fr_1.4fr]">
            <div className="relative border-b border-line p-8 lg:border-r lg:border-b-0 lg:p-10">
              <div className="rune-pattern pointer-events-none absolute inset-0 opacity-70" aria-hidden />
              <div className="relative">
                <Eyebrow>No guesswork</Eyebrow>
                <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em]">If it can&apos;t be measured, it isn&apos;t shown.</h2>
                <p className="mt-4 text-sm leading-relaxed text-muted">Runelens would rather show you a clear gap than a confident guess.</p>
              </div>
            </div>
            <dl className="divide-y divide-line">
              {[
                { g: "isa" as const, t: "From the chain, not a feed", d: "Supply, holders, balances and flows are computed from decoded blocks. Market prices appear only when a named provider returns them." },
                { g: "tiwaz" as const, t: "Evidence on every label", d: "Every wallet label shows its rule, its threshold and the transactions behind it. Labels the index cannot test are marked not evaluable." },
                { g: "hagalaz" as const, t: "Unavailable means unavailable", d: "When a provider is down or coverage is partial, the page says so. No placeholders, no demo data, no back-filled numbers." },
              ].map((p) => (
                <div key={p.t} className="flex gap-5 p-6 lg:px-10">
                  <Glyph name={p.g} className="mt-0.5 h-6 w-4 shrink-0 text-accent" />
                  <div>
                    <dt className="font-medium text-ink">{p.t}</dt>
                    <dd className="mt-1.5 text-sm leading-relaxed text-muted">{p.d}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────── */}
      <section className="mx-auto max-w-3xl px-5 pt-28 text-center">
        <GlyphRule names={["ansuz", "raidho", "sowilo"]} />
        <h2 className="mt-10 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Start reading the chain.</h2>
        <p className="mx-auto mt-4 max-w-md text-muted">Browse everything without an account. Sign up to keep watchlists, notes, alerts and a dashboard laid out your way.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard" className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-5 text-sm font-medium text-accent-ink hover:bg-accent-strong">Open the dashboard <ArrowRight className="size-4" /></Link>
          <Link href="/register" className="inline-flex h-11 items-center rounded-md px-5 text-sm font-medium text-ink hairline hover:bg-surface">Create a free account</Link>
        </div>
      </section>
    </>
  );
}

function Num({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{value === undefined ? <span className="text-faint">—</span> : compact(value)}</dd>
    </div>
  );
}

function EtchingMarquee() {
  const q = useQuery({ queryKey: ["etchings-marquee"], queryFn: () => api<Etchings>("/api/etchings?limit=16") });
  const items = q.data?.items ?? [];
  if (q.isError) return <p className="mx-auto max-w-6xl px-5 text-sm text-muted">The etching feed is unavailable right now.</p>;
  if (!items.length) return <p className="mx-auto max-w-6xl px-5 text-sm text-faint">{q.isLoading ? "Reading recent etchings…" : "No etchings in the indexed blocks yet."}</p>;
  const row = [...items, ...items];
  return (
    <div className="fade-x overflow-hidden" style={{ maskImage: "linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)" }}>
      <ul className="rc-marquee flex w-max gap-3 py-1">
        {row.map((r, i) => (
          <li key={`${r.id}-${i}`} aria-hidden={i >= items.length}>
            <Link href={`/runes/${encodeURIComponent(r.id)}`} tabIndex={i >= items.length ? -1 : undefined} className="flex w-[260px] items-center gap-3 rounded-[10px] bg-surface px-4 py-3 hairline transition-colors hover:bg-raised">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-raised text-lg text-ink hairline">{r.symbol ?? "¤"}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink">{r.spacedName}</span>
                <span className="tnum block font-mono text-[11px] text-faint">#{int(r.number)} · block {int(r.block)} · {ago(r.etchedAt)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
