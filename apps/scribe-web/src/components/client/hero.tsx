"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn, fmtInt, timeAgo } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

/* ───────────────────────────── Headline */

export function HeroHeadline() {
  const reduce = useReducedMotion();
  const words = ["Bitcoin", "writes."];
  return (
    <h1 className="serif text-[3rem] leading-[0.98] tracking-[-0.025em] sm:text-[4.6rem] xl:text-[5.4rem]">
      <span className="block">
        {words.map((w, i) => [
          i > 0 ? " " : null,
          <motion.span key={w} className="inline-block" initial={{ opacity: 0, y: reduce ? 0 : 28, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.8, delay: 0.1 + i * 0.12, ease: EASE }}>
            {w}
          </motion.span>,
        ])}
      </span>{" "}
      <motion.span className="relative inline-block pb-3" initial={{ opacity: 0, y: reduce ? 0 : 28, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.8, delay: 0.38, ease: EASE }}>
        <em className="text-ember-grad pr-2">Scribe observes.</em>
        <svg viewBox="0 0 400 24" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-[16px] w-full" aria-hidden>
          <motion.path d="M4 16 C 70 6, 130 20, 200 11 S 330 4, 396 13" fill="none" stroke="var(--ember)" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 1, ease: "easeInOut" }} />
        </svg>
      </motion.span>
    </h1>
  );
}

/* ───────────────────────────── Scribe's notebook: observations typed out live */

export type NoteItem = { id: string; title: string; blockHeight: number | null; createdAt: string };

export function Notebook({ notes, height }: { notes: NoteItem[]; height: number | null }) {
  const reduce = useReducedMotion();
  const lines = notes.length ? notes : [{ id: "idle", title: height ? `Nothing worth recording yet. Watching block ${fmtInt(height)}.` : "Nothing worth recording yet.", blockHeight: height, createdAt: new Date().toISOString() }];
  const [idx, setIdx] = useState(0);
  const [n, setN] = useState(0);
  const [phase, setPhase] = useState<"type" | "hold" | "erase">("type");
  const cur = lines[idx % lines.length]!;

  useEffect(() => {
    if (reduce) {
      setN(cur.title.length);
      const t = setTimeout(() => setIdx((i) => i + 1), 7000);
      return () => clearTimeout(t);
    }
    let t: ReturnType<typeof setTimeout>;
    if (phase === "type") {
      if (n < cur.title.length) t = setTimeout(() => setN(n + 1), 24 + Math.random() * 40);
      else t = setTimeout(() => setPhase("hold"), 50);
    } else if (phase === "hold") {
      t = setTimeout(() => setPhase(lines.length > 1 ? "erase" : "hold"), 5200);
    } else {
      if (n > 0) t = setTimeout(() => setN(Math.max(0, n - 3)), 12);
      else
        t = setTimeout(() => {
          setIdx((i) => i + 1);
          setPhase("type");
        }, 250);
    }
    return () => clearTimeout(t);
  }, [n, phase, cur.title, lines.length, reduce]);

  return (
    <div className="relative max-w-xl rounded-2xl border border-night-rule bg-black/20 p-5 sm:p-6">
      {/* ruled notebook lines and margin */}
      <div className="pointer-events-none absolute inset-0 rounded-2xl opacity-[0.07] [background:repeating-linear-gradient(to_bottom,transparent_0,transparent_27px,var(--night-ink)_27px,var(--night-ink)_28px)]" aria-hidden />
      <div className="pointer-events-none absolute inset-y-0 left-10 w-px bg-ember/25" aria-hidden />
      <div className="relative mb-3 flex items-center gap-2 whitespace-nowrap pl-8 text-[10.5px] font-medium uppercase tracking-[0.16em] text-night-dim">
        <span><span className="hidden sm:inline">Scribe&rsquo;s </span>notebook</span>
        {cur.blockHeight && (
          <Link href={`/network/block/${cur.blockHeight}`} className="tnum rounded-full border border-night-rule px-2 py-0.5 normal-case tracking-normal text-night-ink/80 hover:border-ember/60 hover:text-ember-2">
            block {fmtInt(cur.blockHeight)}
          </Link>
        )}
        {notes.length > 0 && <span className="hidden normal-case tracking-normal sm:inline">· {timeAgo(cur.createdAt)}</span>}
        {notes.length > 1 && (
          <span className="ml-auto flex gap-1" aria-hidden>
            {lines.map((l, i) => (
              <span key={l.id} className={cn("h-1 w-3 rounded-full transition-colors", i === idx % lines.length ? "bg-ember" : "bg-white/15")} />
            ))}
          </span>
        )}
      </div>
      <p className="serif relative min-h-[3.9em] pl-8 text-[1.3rem] italic leading-[1.3] text-night-ink sm:text-[1.5rem]" aria-live="polite">
        <span className="sr-only">{cur.title}</span>
        <span aria-hidden>{cur.title.slice(0, n)}</span>
        <span className="quill-caret ml-0.5 inline-block h-[0.95em] w-[2px] translate-y-[0.12em] bg-ember" aria-hidden />
      </p>
    </div>
  );
}

/* ───────────────────────────── Growth rings: every recent block as a ring of the chain's tree */

export type RingBlock = { height: number; hash: string; time: string; txCount: number; weight: number; runestones: number; inscriptions: number; pool: string | null };

const MAX_WEIGHT = 4_000_000;

/** A dash rhythm unique to the block: lengths read from its hash, scaled so the ring averages `seg`. */
function hashDashes(hash: string, seg: number) {
  const vals: number[] = [];
  for (let k = 0; k < 8; k++) {
    const v = parseInt(hash.slice(20 + k * 3, 22 + k * 3), 16) / 255; // skip the leading zeros of the hash
    vals.push(k % 2 === 0 ? seg * (0.35 + v * 1.4) : seg * (0.12 + v * 0.45));
  }
  return vals.map((v) => v.toFixed(1)).join(" ");
}

/** Interpolates the ring colour by age: deep lapis at the center, through violet, warming toward ember. */
function ringColor(age: number) {
  const stops: [number, [number, number, number]][] = [
    [0, [63, 96, 170]],
    [0.55, [132, 140, 230]],
    [0.85, [214, 150, 200]],
    [1, [240, 160, 110]],
  ];
  let i = 0;
  while (i < stops.length - 2 && age > stops[i + 1]![0]) i++;
  const [a0, c0] = stops[i]!;
  const [a1, c1] = stops[i + 1]!;
  const t = Math.min(1, Math.max(0, (age - a0) / (a1 - a0)));
  const c = c0.map((v, j) => Math.round(v + (c1[j]! - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Deterministic angles from the block's own hash, so each ring's markings are that block's signature. */
function hashAngles(hash: string, count: number, salt: number) {
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    const pos = (k * 4 + salt * 7) % (hash.length - 4);
    out.push((parseInt(hash.slice(pos, pos + 4), 16) / 0xffff) * 360);
  }
  return out;
}

export function GrowthRings({ blocks, mempoolTx, tip }: { blocks: RingBlock[]; mempoolTx: number | null; tip: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const router = useRouter();
  const ordered = useMemo(() => [...blocks].sort((a, b) => a.height - b.height), [blocks]);
  const C = 400;
  const inner = 92;
  const outer = 340;
  const step = ordered.length ? (outer - inner) / ordered.length : 0;
  const shown = hover !== null ? ordered.find((b) => b.height === hover) : null;

  if (!ordered.length) return null;

  return (
    <div className="relative aspect-square w-full">
      <svg viewBox="0 0 800 800" className="size-full overflow-visible" role="img" aria-label={`The last ${ordered.length} indexed blocks drawn as growth rings, oldest at the center`}>
        <defs>
          <radialGradient id="ring-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--ember)" stopOpacity=".35" />
            <stop offset="100%" stopColor="var(--ember)" stopOpacity="0" />
          </radialGradient>
          <path id="mempool-arc" d={`M ${C - (outer + 40)} ${C} A ${outer + 40} ${outer + 40} 0 0 1 ${C + outer + 40} ${C}`} fill="none" />
        </defs>
        <circle cx={C} cy={C} r={inner + 40} fill="url(#ring-core)" />

        {ordered.map((b, i) => {
          const r = inner + step * (i + 0.5);
          const newest = i === ordered.length - 1;
          const fill = Math.min(1, b.weight / MAX_WEIGHT);
          const circ = 2 * Math.PI * r;
          const segs = Math.max(6, Math.min(90, Math.round(b.txCount / 35)));
          const seg = circ / segs;
          const active = hover === b.height;
          const dim = hover !== null && !active;
          const runeDots = hashAngles(b.hash, Math.min(14, Math.ceil(b.runestones / 25)), 1);
          const inscDots = hashAngles(b.hash, Math.min(14, Math.ceil(b.inscriptions / 25)), 5);
          const age = ordered.length > 1 ? i / (ordered.length - 1) : 1;
          const color = newest ? "var(--ember)" : ringColor(age * 0.92);
          return (
            <motion.g key={b.height} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: dim ? 0.25 : 1, scale: 1 }} transition={{ duration: 0.9, delay: hover === null ? 0.3 + i * 0.035 : 0, ease: EASE }} style={{ transformOrigin: "400px 400px" }}>
              <g className="ring-spin" style={{ transformOrigin: "400px 400px", animationDuration: `${120 + i * 9}s`, animationDirection: i % 2 ? "reverse" : "normal" }}>
                <circle cx={C} cy={C} r={r} fill="none" stroke={color} strokeOpacity={active ? 1 : 0.35 + age * 0.55} strokeWidth={1.2 + fill * (step * 0.42)} strokeDasharray={hashDashes(b.hash, seg)} strokeLinecap="round" className={newest ? "ring-breathe" : undefined} />
                {runeDots.map((a, k) => (
                  <circle key={`r${k}`} cx={C + r * Math.cos((a * Math.PI) / 180)} cy={C + r * Math.sin((a * Math.PI) / 180)} r={2.6} fill="var(--ember-2)" />
                ))}
                {inscDots.map((a, k) => (
                  <circle key={`i${k}`} cx={C + r * Math.cos((a * Math.PI) / 180)} cy={C + r * Math.sin((a * Math.PI) / 180)} r={2.2} fill="#b9d2ff" />
                ))}
              </g>
              <circle
                cx={C} cy={C} r={r} fill="none" stroke="transparent" strokeWidth={Math.max(step, 8)} pointerEvents="stroke"
                role="link" tabIndex={0} aria-label={`Block ${b.height}`}
                onClick={() => router.push(`/network/block/${b.height}`)}
                onKeyDown={(e) => e.key === "Enter" && router.push(`/network/block/${b.height}`)}
                onMouseEnter={() => setHover(b.height)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(b.height)} onBlur={() => setHover(null)}
                className="cursor-pointer outline-none"
              />
            </motion.g>
          );
        })}

        {/* the ring still forming: transactions waiting in the mempool */}
        <circle cx={C} cy={C} r={outer + 22} fill="none" stroke="var(--ember)" strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="3 9" className="dash-march-slow" style={{ transformOrigin: "400px 400px" }} />
        <text fill="var(--ember-2)" fontFamily="var(--font-mono)" fontSize="13" letterSpacing="3">
          <textPath href="#mempool-arc" startOffset="50%" textAnchor="middle">
            {mempoolTx !== null ? `NEXT RING FORMING · ${fmtInt(mempoolTx)} TX WAITING` : "NEXT RING FORMING"}
          </textPath>
        </text>
      </svg>

      {/* center readout */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.div key={shown?.height ?? "tip"} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.18 }} className="text-center">
            {shown ? (
              <>
                <div className="text-[9.5px] uppercase tracking-[0.18em] text-night-dim">block</div>
                <div className="serif tnum text-[1.4rem] leading-none text-night-ink sm:text-[1.8rem]">{fmtInt(shown.height)}</div>
                <div className="mt-1.5 space-y-0.5 text-[10px] text-night-dim sm:text-[11px]">
                  <div>
                    {fmtInt(shown.txCount)} tx · {Math.round((shown.weight / MAX_WEIGHT) * 100)}% full
                  </div>
                  <div>
                    <span className="text-ember-2">{fmtInt(shown.runestones)} runes</span> · <span className="text-[#b9d2ff]">{fmtInt(shown.inscriptions)} insc</span>
                  </div>
                  <div>{timeAgo(shown.time)}</div>
                </div>
              </>
            ) : (
              <>
                <div className="text-[9.5px] uppercase tracking-[0.18em] text-night-dim">tip</div>
                <div className="serif tnum text-[1.5rem] leading-none text-night-ink sm:text-[2rem]">{tip !== null ? fmtInt(tip) : "—"}</div>
                <div className="mt-1.5 text-[10px] text-night-dim sm:text-[11px]">{ordered.length} rings witnessed</div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ───────────────────────────── Live ticker */

export type TickerItem = { id: string; kind: string; title: string; href: string };

export function Ticker({ items }: { items: TickerItem[] }) {
  if (!items.length) return null;
  const row = (dup: boolean) =>
    items.map((it) => (
      <Link key={`${it.id}${dup ? "-d" : ""}`} href={it.href} tabIndex={dup ? -1 : undefined} aria-hidden={dup || undefined} className="group inline-flex items-center gap-2.5 px-6 text-[13px] text-night-dim transition-colors hover:text-night-ink">
        <span className={cn("size-1.5 rotate-45", it.kind === "etching" ? "bg-ember" : it.kind === "movement" ? "bg-[#b9d2ff]" : it.kind === "event" ? "bg-amber" : "bg-white/40")} />
        <span className="text-[10px] uppercase tracking-[0.16em] text-night-dim/70">{it.kind}</span>
        <span className="group-hover:underline">{it.title}</span>
      </Link>
    ));
  return (
    <div className="group/ticker relative overflow-hidden border-t border-night-rule bg-black/25 py-3.5 [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
      <div className="ticker-track inline-flex whitespace-nowrap group-hover/ticker:[animation-play-state:paused]">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

/** The latest block hash drifting across the top of the hero, faint, as a texture. */
export function HashDrift({ hash }: { hash: string | null }) {
  if (!hash) return null;
  const line = `${hash}  ·  `.repeat(4);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-4 -z-10 overflow-hidden whitespace-nowrap font-mono text-[11px] tracking-[0.2em] text-white/[0.07] select-none" aria-hidden>
      <div className="hash-drift inline-block">
        {line}
        {line}
      </div>
    </div>
  );
}
