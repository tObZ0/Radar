"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BIRTH_HEIGHT, MOODS, walkerName, type Game, type Life, type Me, type Mood, type Step } from "@/lib/beast/life";
import { BEAST_NAME } from "@/lib/beast/name";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { Beast } from "./beast";
import { Footprint } from "./footprint";
import { shareFootprint } from "./share";

/** `color` is for light backgrounds, `track` for the trail. */
const COPY: Record<Mood, { label: string; now: string; rule: string; color: string; track: string }> = {
  feast: { label: "Feast", now: "is feasting", rule: "Fees at least 40% above usual", color: "#b5301c", track: "#5e0f0a" },
  graze: { label: "Graze", now: "is grazing", rule: "Fees close to usual", color: "#4b2450", track: "#7d3f20" },
  famine: { label: "Famine", now: "is starving", rule: "Fees at least 30% below usual", color: "#8a6a7e", track: "#eab48c" },
  frenzy: { label: "Frenzy", now: "is in a frenzy", rule: "Arrives under 2 minutes after the last block", color: "#0f6b66", track: "#0b4a4a" },
};
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const num = (n: number) => n.toLocaleString("en-US");
const duration = (s: number) => (s < 0 ? "moments" : s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`);

const describe = (s: Step) => {
  const pct = Math.round((s.ratio - 1) * 100);
  return `${num(s.txs)} transactions and ${(s.fees / 1e8).toFixed(4)} BTC in fees, ${pct === 0 ? "the usual amount" : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than usual`}. It came ${duration(s.gap)} after the block before.`;
};

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor(now / 1000) - since);
  return <span className="font-mono tabular-nums">{s >= 3600 && `${Math.floor(s / 3600)}:`}{String(Math.floor(s / 60) % 60).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}</span>;
}

function Trail({ steps, mine, prints }: { steps: Step[]; mine?: number; prints: Record<number, number> }) {
  const latest = steps.at(-1)!;
  const [picked, setPicked] = useState<number | null>(null);
  const step = steps.find((s) => s.height === picked) ?? latest;
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollTo, which React would treat as a cleanup function.
    box.current?.scrollTo({ left: box.current.scrollWidth });
  }, [latest.height]);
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
              <Footprint className="size-7 rotate-90" style={{ color: s.height === step.height ? COPY[s.mood].color : COPY[s.mood].track }} toe={s.height === mine ? "#f7931a" : "currentColor"} />
            </button>
          </li>
        ))}
      </ol>
      <div className="min-h-28 px-4 pb-4 sm:px-8" data-testid="step">
        <p className="text-lg font-bold">Block {num(step.height)}: {COPY[step.mood].label}</p>
        <p className="max-w-2xl">
          {describe(step)}
          {prints[step.height] ? ` ${plural(prints[step.height]!, "person", "people")} stepped in here.` : ""}
        </p>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 px-4 pb-6 text-sm sm:px-8" aria-label="Footprint colours">
        {MOODS.map((m) => (
          <li key={m} className="flex items-center gap-2"><span className="size-3" style={{ background: COPY[m].track }} />{COPY[m].label}</li>
        ))}
      </ul>
    </section>
  );
}

function Guess({ game, next, steps, busy, error, onGuess }: { game: Game; next: number; steps: Step[]; busy: boolean; error: string | null; onGuess: (m: Mood) => void }) {
  const { me, crowd } = game;
  // A guess for a block that has just landed stays "open" until it is scored a moment later.
  const open = me?.guess ?? null;
  const calls = MOODS.reduce((n, m) => n + crowd.counts[m], 0);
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
              disabled={!!open || busy}
              aria-pressed={chosen}
              onClick={() => onGuess(m)}
              className={cn("border-2 border-[var(--ink)] p-4 text-left enabled:hover:bg-[var(--sun)]", chosen ? "bg-[var(--ink)] text-[var(--paper)]" : open ? "bg-[var(--sky)] text-[var(--ink-soft)]" : "bg-[var(--paper)]")}
            >
              <span className="flex items-baseline justify-between text-xl font-bold">
                {COPY[m].label}
                {crowd.counts[m] > 0 && <span className="text-sm">{plural(crowd.counts[m], "call")}</span>}
              </span>
              <span className="block text-sm">{COPY[m].rule}</span>
              <span className="mt-2 block font-mono text-xs tabular-nums">{steps.filter((s) => s.mood === m).length} of the last {steps.length}</span>
              <span className="mt-2 block h-1.5 bg-black/10"><span className="block h-full bg-[var(--toe)]" style={{ width: `${calls ? (crowd.counts[m] / calls) * 100 : 0}%` }} /></span>
            </button>
          );
        })}
      </div>
      <div role="status" className="mt-4 min-h-6" data-testid="guess-status">
        {error ? (
          <p className="font-bold text-[#a02a17]">{error}</p>
        ) : open ? (
          <p>You called <b>{COPY[open.mood].label.toLowerCase()}</b> for block {num(open.height)}. This page updates when the block arrives.</p>
        ) : me?.last ? (
          <p>
            Block {num(me.last.height)} was a <b>{COPY[me.last.actual].label.toLowerCase()}</b>. {me.last.guess === me.last.actual ? "You called it." : `You called ${COPY[me.last.guess].label.toLowerCase()}, so your streak starts over.`}
          </p>
        ) : null}
      </div>
      {me && <p className="mt-2 font-mono text-sm tabular-nums">Streak {me.streak} · Best {me.best} · {me.right} of {me.total} right</p>}
    </section>
  );
}

function Board({ game }: { game: Game }) {
  return (
    <section aria-labelledby="board">
      <h2 id="board" className="text-3xl font-black tracking-tight">Longest streaks</h2>
      {game.board.length ? (
        <ol className="mt-4 divide-y-2 divide-[var(--sun)]">
          {game.board.map((p, i) => (
            <li key={p.id} className={cn("flex items-baseline gap-3 py-2", p.id === game.me?.id && "font-bold")}>
              <span className="w-6 font-mono tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{walkerName(p.id)}{p.id === game.me?.id && " (you)"}</span>
              <span className="font-mono tabular-nums">{p.streak} in a row</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-[var(--ink-soft)]">Nobody is on a streak right now. One right call puts you on top.</p>
      )}
    </section>
  );
}

export function BeastPage() {
  const { data, isError, refetch, isFetching } = useQuery({ queryKey: ["beast"], queryFn: async () => (await api.get<Life>("/api/beast")).data, refetchInterval: 10_000 });
  const now = data?.steps.at(-1);
  const client = useQueryClient();
  const game = useQuery({ queryKey: ["beast-game"], queryFn: async () => (await api.get<Game>("/api/beast/game")).data, refetchInterval: 10_000 });
  // The server decides everything; an action just refreshes what it says.
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ["beast"] }), client.invalidateQueries({ queryKey: ["beast-game"] })]);
  const apply = (me: Me) => client.setQueryData<Game>(["beast-game"], (g) => g && { ...g, me });
  const guess = useMutation({ mutationFn: async (mood: Mood) => (await api.post<Me>("/api/beast/guess", { height: now!.height + 1, mood })).data, onSuccess: apply, onSettled: refresh });
  const step = useMutation({ mutationFn: async () => (await api.post<Me>("/api/beast/footprint")).data, onSuccess: apply, onSettled: refresh });
  const mark = game.data?.me?.footprint;

  // Celebrate blocks that land while the page is open, not the one it loaded with.
  const seen = useRef<number | null>(null);
  const [landed, setLanded] = useState<number | null>(null);
  const height = now?.height;
  useEffect(() => {
    if (height === undefined) return;
    if (seen.current !== null && height > seen.current) setLanded(height);
    seen.current = height;
  }, [height]);
  useEffect(() => {
    if (landed === null) return;
    const t = setTimeout(() => setLanded(null), 8_000);
    return () => clearTimeout(t);
  }, [landed]);

  return (
    <div className="beast-page min-h-screen">
      <header className="relative overflow-hidden">
        <div className="px-4 pt-6 sm:px-8">
          <h1 className="flex items-center gap-3 text-6xl leading-none font-black tracking-tighter sm:text-8xl lg:text-9xl">
            <Footprint className="h-[0.8em] w-auto shrink-0" /> {BEAST_NAME}
          </h1>
          <p className="mt-3 text-xl font-bold sm:text-2xl">One block. One step.</p>
          <p className="mt-2 max-w-md text-[var(--ink-soft)]">
            A beast walking the Bitcoin blockchain, eating every block it steps on. It woke at block {num(BIRTH_HEIGHT)}
            {now ? <> and has taken <b className="text-[var(--ink)] tabular-nums" data-testid="steps">{num(now.height - BIRTH_HEIGHT)}</b> steps since.</> : "."}
          </p>
          {now && (
            <div className="mt-6" data-testid="now">
              <p role="status" key={landed} className={cn("text-2xl font-black tracking-tight", landed && "beast-land inline-block bg-[var(--ink)] px-3 py-1 text-[var(--paper)]")}>
                {landed ? `Stomp! Block ${num(landed)}: ${COPY[now.mood].label.toLowerCase()}.` : `${BEAST_NAME} ${COPY[now.mood].now}.`}
              </p>
              <p className="mt-1 text-[var(--ink-soft)]">Last step <Clock since={now.timestamp} /> ago</p>
            </div>
          )}
        </div>
        <div className="relative mx-auto mt-4 w-[min(92vw,760px)] lg:-mt-60 lg:mr-[5vw] lg:w-[min(52vw,760px)]">
          {now && data ? (
            <div key={landed} className={landed ? "beast-stomp" : undefined}>
              <Beast mood={now.mood} armour={data.armour} label={`${BEAST_NAME} ${COPY[now.mood].now}, with ${data.armour} of 6 armour plates`} />
            </div>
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

      {now && data && <Trail steps={data.steps} mine={mark?.height} prints={game.data?.footprints.recent ?? {}} />}

      {now && data && !game.data && (
        <p className="px-4 py-12 text-center text-[var(--ink-soft)] sm:px-8" role={game.isError ? "alert" : undefined}>
          {game.isError ? "The guessing game is resting. It will be back as soon as the server responds." : "Loading the game…"}
        </p>
      )}
      {now && data && game.data && (
        <main className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Guess game={game.data} next={now.height + 1} steps={data.steps} busy={guess.isPending} error={guess.error?.message ?? null} onGuess={(m) => guess.mutate(m)} />
          <div className="space-y-12">
          <Board game={game.data} />
          <section aria-labelledby="mark">
            <h2 id="mark" className="text-3xl font-black tracking-tight">Your footprint</h2>
            {mark ? (
              <>
              <div className="mt-4 flex items-center gap-5" data-testid="footprint">
                <Footprint className="h-28 w-auto shrink-0" style={{ color: COPY[mark.mood].color }} />
                <p>{game.data.me && <b className="block">{walkerName(game.data.me.id)}</b>}You joined at block <b className="tabular-nums">{num(mark.height)}</b>, a {COPY[mark.mood].label.toLowerCase()}. {now.height === mark.height ? "The trail starts here." : `${BEAST_NAME} has walked ${num(now.height - mark.height)} ${now.height - mark.height === 1 ? "step" : "steps"} since.`}</p>
              </div>
              <button type="button" onClick={() => void shareFootprint({ name: BEAST_NAME, ...mark, color: COPY[mark.mood].color }).catch(() => undefined)} className="mt-5 border-2 border-[var(--ink)] bg-[var(--paper)] px-5 py-3 font-bold hover:bg-[var(--sun)]">
                Share your footprint
              </button>
              </>
            ) : (
              <>
                <p className="mt-2 text-[var(--ink-soft)]">Mark the block where you joined. You only get one, so pick your moment.{game.data.footprints.total > 0 && ` ${plural(game.data.footprints.total, "person has", "people have")} stepped in so far.`}</p>
                <button type="button" onClick={() => step.mutate()} disabled={step.isPending} className="mt-5 bg-[var(--ink)] px-5 py-3 font-bold text-[var(--paper)] hover:bg-[var(--hide)]">
                  Step in at block {num(now.height)}
                </button>
                {step.error && <p role="alert" className="mt-3 font-bold text-[#a02a17]">{step.error.message}</p>}
              </>
            )}
          </section>
          </div>
        </main>
      )}
      <footer className="px-4 pb-10 text-sm text-[var(--ink-soft)] sm:px-8">
        <p className="max-w-2xl">Guessing is free and wins nothing but a streak. A cookie remembers which walker you are; there is no account to make. Block data from mempool.space.</p>
      </footer>
    </div>
  );
}
