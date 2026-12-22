"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BIRTH_HEIGHT, MOODS, NEW_PLAYER, settle, type Life, type Mood, type Player, type Step } from "@/lib/beast/life";
import { BEAST_NAME } from "@/lib/beast/name";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { Beast } from "./beast";
import { Footprint } from "./footprint";

const COPY: Record<Mood, { label: string; now: string; rule: string; color: string }> = {
  feast: { label: "Feast", now: "is feasting", rule: "Fees at least 40% above usual", color: "#b5301c" },
  graze: { label: "Graze", now: "is grazing", rule: "Fees close to usual", color: "#4b2450" },
  famine: { label: "Famine", now: "is starving", rule: "Fees at least 30% below usual", color: "#8a6a7e" },
  frenzy: { label: "Frenzy", now: "is in a frenzy", rule: "Arrives under 2 minutes after the last block", color: "#0f6b66" },
};
const KEY = "beast-player";
const num = (n: number) => n.toLocaleString("en-US");
const duration = (s: number) => (s < 0 ? "moments" : s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`);

const describe = (s: Step) => {
  const pct = Math.round((s.ratio - 1) * 100);
  return `${num(s.txs)} transactions and ${(s.fees / 1e8).toFixed(4)} BTC in fees, ${pct === 0 ? "the usual amount" : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than usual`}. It came ${duration(s.gap)} after the block before.`;
};

/** Guesses and the footprint live in this browser only; there is no account and nothing to win. */
function usePlayer(steps: Step[] | undefined) {
  const [player, setPlayer] = useState<Player | null>(null);
  useEffect(() => {
    try {
      setPlayer({ ...NEW_PLAYER, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Player>) });
    } catch {
      setPlayer(NEW_PLAYER);
    }
  }, []);
  const settled = player && steps ? settle(player, steps) : player;
  useEffect(() => {
    if (!settled) return;
    if (settled !== player) setPlayer(settled);
    try {
      localStorage.setItem(KEY, JSON.stringify(settled));
    } catch {
      // Private browsing: the game still works until the tab closes.
    }
  }, [settled, player]);
  return [settled, (p: Partial<Player>) => settled && setPlayer({ ...settled, ...p })] as const;
}

function Trail({ steps, mine }: { steps: Step[]; mine?: number }) {
  const latest = steps.at(-1)!;
  const [picked, setPicked] = useState<number | null>(null);
  const step = steps.find((s) => s.height === picked) ?? latest;
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => box.current?.scrollTo({ left: box.current.scrollWidth }), [latest.height]);
  return (
    <section aria-label="Trail" className="bg-[var(--ground-2)] text-[var(--paper)]">
      <ol ref={box} className="flex gap-1 overflow-x-auto px-4 pt-5 pb-3 [scrollbar-color:var(--ground)_transparent] sm:px-8">
        {steps.map((s, i) => (
          <li key={s.height} className={i % 2 ? "pt-5" : "pb-5"}>
            <button
              type="button"
              aria-pressed={s.height === step.height}
              aria-label={`Block ${num(s.height)}, ${COPY[s.mood].label}${s.height === mine ? ", your footprint" : ""}`}
              onClick={() => setPicked(s.height)}
              className={cn("block rounded-sm p-1.5 hover:bg-black/15", s.height === step.height && "bg-[var(--paper)]!")}
            >
              <Footprint className="size-7 rotate-90" style={{ color: s.height === step.height ? COPY[s.mood].color : s.mood === "graze" ? "#7d3f20" : s.mood === "famine" ? "#cf8a60" : s.mood === "feast" ? "#5e0f0a" : "#0b4a4a" }} toe={s.height === mine ? "#f7931a" : "currentColor"} />
            </button>
          </li>
        ))}
      </ol>
      <div className="min-h-28 px-4 pb-6 sm:px-8" data-testid="step">
        <p className="text-lg font-bold">Block {num(step.height)}: {COPY[step.mood].label}</p>
        <p className="max-w-2xl">{describe(step)}</p>
      </div>
    </section>
  );
}

function Guess({ player, next, onGuess }: { player: Player; next: number; onGuess: (m: Mood) => void }) {
  const open = player.guess;
  return (
    <section aria-labelledby="guess" className="min-w-0">
      <h2 id="guess" className="text-3xl font-black tracking-tight">What will it do next?</h2>
      <p className="mt-2 max-w-xl text-[var(--ink-soft)]">Call block {num(open?.height ?? next)}. Bitcoin finds one about every ten minutes, so you will not wait long.</p>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {MOODS.map((m) => {
          const chosen = open?.mood === m;
          return (
            <button
              key={m}
              type="button"
              disabled={!!open}
              aria-pressed={chosen}
              onClick={() => onGuess(m)}
              className={cn("border-2 border-[var(--ink)] p-4 text-left enabled:hover:bg-[var(--sun)]", chosen ? "bg-[var(--ink)] text-[var(--paper)]" : open ? "opacity-45" : "bg-[var(--paper)]")}
            >
              <span className="block text-xl font-bold">{COPY[m].label}</span>
              <span className="text-sm">{COPY[m].rule}</span>
            </button>
          );
        })}
      </div>
      <div role="status" className="mt-4 min-h-6" data-testid="guess-status">
        {open ? (
          <p>You called <b>{COPY[open.mood].label.toLowerCase()}</b> for block {num(open.height)}. This page updates when the block arrives.</p>
        ) : player.last ? (
          <p>
            Block {num(player.last.height)} was a <b>{COPY[player.last.actual].label.toLowerCase()}</b>. {player.last.guess === player.last.actual ? "You called it." : `You called ${COPY[player.last.guess].label.toLowerCase()}, so your streak starts over.`}
          </p>
        ) : null}
      </div>
      <p className="mt-2 font-mono text-sm tabular-nums">Streak {player.streak} · Best {player.best} · {player.right} of {player.total} right</p>
    </section>
  );
}

export function BeastPage() {
  const { data, isError, refetch, isFetching } = useQuery({ queryKey: ["beast"], queryFn: async () => (await api.get<Life>("/api/beast")).data, refetchInterval: 20_000 });
  const [player, update] = usePlayer(data?.steps);
  const now = data?.steps.at(-1);
  const mark = player?.footprint;

  return (
    <div className="beast-page min-h-screen">
      <header className="relative overflow-hidden">
        <div className="relative z-10 px-4 pt-6 sm:px-8">
          <h1 className="flex items-center gap-3 text-6xl leading-none font-black tracking-tighter sm:text-8xl lg:text-9xl">
            <Footprint className="h-[0.8em] w-auto shrink-0" /> {BEAST_NAME}
          </h1>
          <p className="mt-3 text-xl font-bold sm:text-2xl">One block. One step.</p>
          <p className="mt-2 max-w-md text-[var(--ink-soft)]">
            A beast walking the Bitcoin blockchain, eating every block it steps on. It woke at block {num(BIRTH_HEIGHT)}
            {now ? <> and has taken <b className="text-[var(--ink)] tabular-nums" data-testid="steps">{num(now.height - BIRTH_HEIGHT)}</b> steps since.</> : "."}
          </p>
        </div>
        <div className="relative mx-auto mt-4 w-[min(92vw,760px)] lg:-mt-24 lg:mr-[6vw]">
          {now && data ? (
            <Beast mood={now.mood} armour={data.armour} label={`${BEAST_NAME} ${COPY[now.mood].now}, with ${data.armour} of 6 armour plates`} />
          ) : (
            <div className="flex aspect-[2/1] items-center justify-center text-center">
              {isError ? (
                <div role="alert">
                  <p className="text-lg font-bold">{BEAST_NAME} is out of sight.</p>
                  <p className="mb-3 text-[var(--ink-soft)]">Bitcoin block data could not be loaded.</p>
                  <button type="button" onClick={() => void refetch()} disabled={isFetching} className="border-2 border-[var(--ink)] bg-[var(--paper)] px-4 py-2 font-bold hover:bg-[var(--sun)]">Look again</button>
                </div>
              ) : (
                <p className="text-[var(--ink-soft)]">Following the tracks…</p>
              )}
            </div>
          )}
        </div>
        <div className="h-8 overflow-hidden bg-[var(--ground)]" aria-hidden>
          <div className="beast-ground h-3 w-[calc(100%+96px)] bg-[repeating-linear-gradient(90deg,var(--ground-2)_0_24px,transparent_24px_48px)]" />
        </div>
      </header>

      {now && data && <Trail steps={data.steps} mine={mark?.height} />}

      {now && data && player && (
        <main className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Guess player={player} next={now.height + 1} onGuess={(mood) => update({ guess: { height: now.height + 1, mood } })} />
          <section aria-labelledby="mark">
            <h2 id="mark" className="text-3xl font-black tracking-tight">Your footprint</h2>
            {mark ? (
              <div className="mt-4 flex items-center gap-5" data-testid="footprint">
                <Footprint className="h-28 w-auto shrink-0" style={{ color: COPY[mark.mood].color }} />
                <p>You joined at block <b className="tabular-nums">{num(mark.height)}</b>, a {COPY[mark.mood].label.toLowerCase()}. {now.height === mark.height ? "The trail starts here." : `${BEAST_NAME} has walked ${num(now.height - mark.height)} ${now.height - mark.height === 1 ? "step" : "steps"} since.`}</p>
              </div>
            ) : (
              <>
                <p className="mt-2 text-[var(--ink-soft)]">Mark the block where you joined. One per browser, so pick your moment.</p>
                <button type="button" onClick={() => update({ footprint: { height: now.height, mood: now.mood } })} className="mt-5 bg-[var(--ink)] px-5 py-3 font-bold text-[var(--paper)] hover:bg-[var(--hide)]">
                  Step in at block {num(now.height)}
                </button>
              </>
            )}
          </section>
        </main>
      )}
      <footer className="px-4 pb-10 text-sm text-[var(--ink-soft)] sm:px-8">
        <p className="max-w-2xl">There is no token yet. Guessing is free and wins nothing but a streak. Your guesses and footprint are saved in this browser only. Block data from mempool.space.</p>
      </footer>
    </div>
  );
}
