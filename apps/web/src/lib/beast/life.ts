/** The beast's life, derived only from Bitcoin block data. Same blocks in, same beast out. */

export const MOODS = ["feast", "graze", "famine", "frenzy"] as const;
export type Mood = (typeof MOODS)[number];

/** It woke in the block where the Runes protocol went live. */
export const BIRTH_HEIGHT = 840_000;
/** Blocks each bite is compared with. */
export const BASELINE = 36;
/** Footprints shown, about twelve hours. */
export const TRAIL = 72;
export const FRENZY_SECONDS = 120;
const FEAST_RATIO = 1.4;
const FAMINE_RATIO = 0.7;

export interface Block {
  height: number;
  id: string;
  prev: string;
  /** Miner-reported, so it can run slightly backwards. */
  timestamp: number;
  txs: number;
  /** Total fees in sats. */
  fees: number;
}

export interface Step extends Block {
  mood: Mood;
  /** Seconds since the previous block. */
  gap: number;
  /** Fees relative to the median of the previous blocks. */
  ratio: number;
}

export interface Life {
  /** Oldest first. */
  steps: Step[];
  /** Back plates, 0–6: one for every four recent feasts. */
  armour: number;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** `blocks` must be consecutive, oldest first. The first BASELINE blocks only serve as comparison. */
export function live(blocks: Block[]): Life {
  const steps = blocks.slice(BASELINE).map((b, i): Step => {
    const before = blocks.slice(i, i + BASELINE);
    const gap = b.timestamp - before.at(-1)!.timestamp;
    const ratio = b.fees / Math.max(1, median(before.map((x) => x.fees)));
    const mood: Mood = gap < FRENZY_SECONDS ? "frenzy" : ratio >= FEAST_RATIO ? "feast" : ratio <= FAMINE_RATIO ? "famine" : "graze";
    return { ...b, gap, ratio, mood };
  });
  return { steps, armour: Math.min(6, Math.floor(steps.filter((s) => s.mood === "feast").length / 4)) };
}

export interface Player {
  guess: { height: number; mood: Mood } | null;
  streak: number;
  best: number;
  right: number;
  total: number;
  /** Outcome of the latest settled guess. */
  last: { height: number; guess: Mood; actual: Mood } | null;
  /** The step during which this visitor left a footprint. */
  footprint: { height: number; mood: Mood } | null;
}

export const NEW_PLAYER: Player = { guess: null, streak: 0, best: 0, right: 0, total: 0, last: null, footprint: null };

/** Guesses older than this can no longer be looked up. */
export const GUESS_MEMORY = 4_320;

/** Settles an open guess once its block is among `steps`. Guesses nobody can look up any more are dropped without breaking the streak. */
export function settle(p: Player, steps: Step[]): Player {
  if (!p.guess || !steps.length) return p;
  const { height, mood } = p.guess;
  if (height <= steps.at(-1)!.height - GUESS_MEMORY) return { ...p, guess: null };
  const step = steps.find((s) => s.height === height);
  if (!step) return p;
  const hit = step.mood === mood;
  const streak = hit ? p.streak + 1 : 0;
  return { ...p, guess: null, streak, best: Math.max(p.best, streak), right: p.right + (hit ? 1 : 0), total: p.total + 1, last: { height, guess: mood, actual: step.mood } };
}
