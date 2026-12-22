/**
 * Mint race: a toy model of the fee auction during a popular rune mint. Nothing here touches Bitcoin.
 * Simplifications: every mint is 150 vB, each block has room for a fixed number of mints, and bids that
 * miss a block are dropped for free instead of waiting in the mempool.
 */
export const MINT_VBYTES = 150;
export const SLOTS_PER_BLOCK = 24;
export const START_BUDGET = 150_000;
export const RACE_MINTS = 400;
export const MAX_BIDS = 6;

export interface Racer {
  id: string;
  label: string;
  budget: number;
  minted: number;
}

export interface Race {
  seed: number;
  block: number;
  cap: number;
  minted: number;
  /** Going fee rate, sat/vB. */
  market: number;
  racers: Racer[];
  last: { won: number; bid: number; clearing: number } | null;
}

export const YOU = "you";
const BOTS: Record<string, { label: string; fee: number; bids: number }> = {
  patient: { label: "Patient bot", fee: 1.02, bids: 5 },
  steady: { label: "Steady bot", fee: 1.18, bids: 4 },
  whale: { label: "Whale bot", fee: 1.45, bids: 5 },
};

/** mulberry32: returns [value in 0..1, next seed]. */
function rand(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function newRace(seed: number, cap: number): Race {
  return {
    seed,
    block: 0,
    cap: Math.min(cap, RACE_MINTS),
    minted: 0,
    market: 12,
    racers: [{ id: YOU, label: "You", budget: START_BUDGET, minted: 0 }, ...Object.entries(BOTS).map(([id, b]) => ({ id, label: b.label, budget: START_BUDGET, minted: 0 }))],
    last: null,
  };
}

export const isOver = (r: Race) => r.minted >= r.cap;

/** Mines one block. `fee` is the player's sat/vB, `bids` how many mints they broadcast. */
export function mineBlock(race: Race, fee: number, bids: number): Race {
  if (isOver(race)) return race;
  let seed = race.seed;
  const rnd = () => {
    const [v, s] = rand(seed);
    seed = s;
    return v;
  };

  const pool: { id: string | null; fee: number; tie: number }[] = [];
  let bid = 0;
  for (const r of race.racers) {
    const bot = BOTS[r.id];
    const f = bot ? Math.max(1, Math.round(race.market * bot.fee * (0.9 + rnd() * 0.2))) : fee;
    const n = Math.min(bot ? bot.bids : bids, MAX_BIDS, Math.floor(r.budget / (f * MINT_VBYTES)));
    if (!bot) bid = n;
    for (let i = 0; i < n; i++) pool.push({ id: r.id, fee: f, tie: rnd() });
  }
  const crowd = 12 + Math.floor(rnd() * 20);
  for (let i = 0; i < crowd; i++) pool.push({ id: null, fee: Math.max(1, Math.round(race.market * (0.5 + rnd()))), tie: rnd() });

  const included = pool.sort((a, b) => b.fee - a.fee || a.tie - b.tie).slice(0, Math.min(SLOTS_PER_BLOCK, race.cap - race.minted));
  const racers = race.racers.map((r) => {
    const mine = included.filter((b) => b.id === r.id);
    return { ...r, minted: r.minted + mine.length, budget: r.budget - mine.reduce((s, b) => s + b.fee * MINT_VBYTES, 0) };
  });
  const minted = race.minted + included.length;
  // Fees drift at random and heat up as the mint runs out.
  const drift = 0.82 + rnd() * 0.4 + 0.12 * (minted / race.cap);
  return {
    ...race,
    seed,
    block: race.block + 1,
    minted,
    market: Math.min(80, Math.max(4, race.market * drift)),
    racers,
    last: { bid, won: included.filter((b) => b.id === YOU).length, clearing: included.at(-1)!.fee },
  };
}

export const standings = (r: Race) => [...r.racers].sort((a, b) => b.minted - a.minted || b.budget - a.budget);
