import { describe, expect, it } from "vitest";
import { growPlant, PLANT_WIDTH } from "@/lib/plant";
const tip = (d: string) => Number(d.split(/[ L]/).at(-1));
describe("launch plants", () => {
  it("are as tall as the share sold", () => { for (const p of [0.1, 0.33, 0.5, 0.91, 1]) expect(tip(growPlant("0xabc", "taxfree", p, false, 20).stems[0].d)).toBeCloseTo(200 * (1 - p), 1); });
  it("depend only on the seed, whatever its letter case", () => { expect(growPlant("0xAbC", "taxed", 0.7, false)).toEqual(growPlant("0xabc", "taxed", 0.7, false)); expect(growPlant("0xabd", "taxed", 0.7, false)).not.toEqual(growPlant("0xabc", "taxed", 0.7, false)); });
  it("flower only on graduation, and bear fruit only when taxed", () => { expect(growPlant("a", "taxfree", 0.99, false).blooms).toEqual([]); expect(growPlant("a", "taxfree", 1, true).blooms.length).toBeGreaterThan(0); expect(growPlant("a", "taxfree", 1, false).fruits).toEqual([]); });
  it("mirror both stems of a Fair Launch", () => {
    const p = growPlant("fair", "fair", 1, false); const half = p.leaves.length / 2;
    p.leaves.slice(0, half).forEach((l, i) => expect(l.at[0] + p.leaves[half + i].at[0]).toBeCloseTo(PLANT_WIDTH, 5));
  });
});
