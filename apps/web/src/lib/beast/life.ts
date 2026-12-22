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

/** Guesses older than this are dropped unscored. */
export const GUESS_MEMORY = 4_320;

/** One visitor's game, as the server sees it. */
export interface Me {
  id: number;
  streak: number;
  best: number;
  right: number;
  total: number;
  guess: { height: number; mood: Mood } | null;
  last: { height: number; guess: Mood; actual: Mood } | null;
  footprint: { height: number; mood: Mood } | null;
}

export interface Game {
  me: Me | null;
  /** Everyone's calls for the next block. */
  crowd: { height: number; counts: Record<Mood, number> };
  board: { id: number; streak: number; right: number; total: number }[];
  /** Footprints left on recent blocks, by height. */
  footprints: { total: number; recent: Record<number, number> };
}

const FIRST = ["Dusty", "Lucky", "Quiet", "Bold", "Rusty", "Swift", "Sleepy", "Brave", "Odd", "Merry", "Stormy", "Golden", "Wild", "Gentle", "Hungry", "Clever", "Restless"];
const SECOND = ["Boot", "Claw", "Heel", "Hoof", "Paw", "Sole", "Stride", "Talon", "Toe", "Tracker", "Walker", "Wanderer", "Stomper"];
/** Names are made up from the visitor's number, so nobody can post an abusive one. */
export const walkerName = (id: number) => `${FIRST[id % FIRST.length]} ${SECOND[id % SECOND.length]} #${id}`;
