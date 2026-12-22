import { describe, expect, it } from "vitest";
import { BASELINE, GUESS_MEMORY, NEW_PLAYER, live, settle, type Block } from "@/lib/beast/life";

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

describe("guesses", () => {
  const { steps } = live(chain([{ gap: 600, fees: 1000 }, { gap: 600, fees: 9000 }]));
  const [graze, feast] = [steps[0]!.height, steps[1]!.height];
  it("extends the streak on a hit and resets it on a miss", () => {
    const hit = settle({ ...NEW_PLAYER, streak: 2, best: 2, guess: { height: feast, mood: "feast" } }, steps);
    expect(hit).toMatchObject({ guess: null, streak: 3, best: 3, right: 1, total: 1 });
    expect(settle({ ...hit, guess: { height: graze, mood: "feast" } }, steps)).toMatchObject({ streak: 0, best: 3, right: 1, total: 2, last: { actual: "graze" } });
  });
  it("waits for unmined blocks and forgives very old guesses", () => {
    const waiting = { ...NEW_PLAYER, guess: { height: feast + 1, mood: "feast" as const } };
    expect(settle(waiting, steps)).toBe(waiting);
    expect(settle({ ...NEW_PLAYER, streak: 4, guess: { height: feast - GUESS_MEMORY, mood: "feast" } }, steps)).toMatchObject({ guess: null, streak: 4, total: 0 });
  });
  it("keeps a guess that has left the trail until its block is looked up", () => {
    const away = { ...NEW_PLAYER, streak: 1, guess: { height: 50, mood: "graze" as const } };
    expect(settle(away, steps)).toBe(away);
    expect(settle(away, [{ ...steps[0]!, height: 50 }, ...steps])).toMatchObject({ guess: null, streak: 2 });
  });
});
