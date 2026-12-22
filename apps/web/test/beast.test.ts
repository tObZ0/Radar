import { describe, expect, it } from "vitest";
import { BASELINE, live, walkerName, type Block } from "@/lib/beast/life";

const chain = (tail: { gap: number; fees: number }[]): Block[] => {
  let t = 1_000_000;
  return [...Array.from({ length: BASELINE }, () => ({ gap: 600, fees: 1000 })), ...tail].map(({ gap, fees }, i) => ({ height: 100 + i, id: `${i}`, prev: `${i - 1}`, timestamp: (t += gap), txs: 1, fees }));
};
const moods = (tail: { gap: number; fees: number }[]) => live(chain(tail)).steps.map((s) => s.mood);

describe("beast life", () => {
  it("reads a mood from fees and timing", () => {
    expect(moods([{ gap: 600, fees: 1400 }, { gap: 600, fees: 1000 }, { gap: 600, fees: 700 }, { gap: 119, fees: 5000 }, { gap: -30, fees: 1000 }, { gap: 120, fees: 1000 }])).toEqual(["feast", "graze", "famine", "frenzy", "frenzy", "graze"]);
  });
  it("survives blocks without fees", () => expect(moods([{ gap: 600, fees: 0 }])).toEqual(["famine"]));
  it("grows a plate per four feasts, at most six", () => {
    expect(live(chain(Array(3).fill({ gap: 600, fees: 9000 }))).armour).toBe(0);
    expect(live(chain(Array(4).fill({ gap: 600, fees: 9000 }))).armour).toBe(1);
    expect(live(chain(Array.from({ length: 40 }, (_, i) => ({ gap: 600, fees: 9000 * 2 ** i })))).armour).toBe(6);
  });
});

it("gives neighbouring walkers different names", () => {
  expect(new Set(Array.from({ length: 221 }, (_, i) => walkerName(i + 1).replace(/ #.*/, ""))).size).toBe(221);
});
