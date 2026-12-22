import { describe, expect, it } from "vitest";
import { START_BUDGET, YOU, isOver, mineBlock, newRace, standings, type Race } from "@/lib/mint-race";

const play = (seed: number, fee: (r: Race) => number, bids: number, cap = 400) => {
  let r = newRace(seed, cap);
  while (!isOver(r)) {
    if (r.block > 200) throw new Error("race never ends");
    r = mineBlock(r, fee(r), bids);
  }
  return r;
};
const you = (r: Race) => r.racers.find((x) => x.id === YOU)!;

describe("mint race", () => {
  it("always finishes exactly at the cap and never overspends", () => {
    for (let s = 0; s < 200; s++) {
      const r = play(s, (x) => Math.round(x.market * 1.2), 3);
      expect(r.minted).toBe(400);
      expect(r.racers.every((x) => x.budget >= 0)).toBe(true);
      expect(r.racers.reduce((n, x) => n + x.minted, 0)).toBeLessThanOrEqual(400);
    }
    expect(play(1, () => 10, 3, 5).minted).toBe(5);
  });
  it("is deterministic per seed", () => expect(play(7, () => 20, 4)).toEqual(play(7, () => 20, 4)));
  it("charges nothing when the player sits out", () => expect(you(play(3, () => 20, 0))).toMatchObject({ minted: 0, budget: START_BUDGET }));
  it("is winnable but not free: sensible bidding wins sometimes, lowballing never", () => {
    const wins = (f: (r: Race) => number, n: number) => Array.from({ length: 200 }, (_, s) => play(s, f, n)).filter((r) => standings(r)[0]!.id === YOU).length;
    const good = wins((r) => Math.ceil(r.market * 1.1), 5);
    expect(good).toBeGreaterThan(60);
    expect(good).toBeLessThan(200);
    expect(wins(() => 1, 6)).toBe(0);
  });
});
