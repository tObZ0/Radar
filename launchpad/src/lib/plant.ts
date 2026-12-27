import type { Kind } from "./math";

// Grows a plant along the edges of a diamond lattice. The seed fixes its whole shape; progress
// decides how much of it is showing, so the height of the tip is the share sold.
export const PLANT_WIDTH = 120;
const C = 10, MID = PLANT_WIDTH / 2;
export type Point = [number, number];
export interface Leaf { at: Point; angle: number; size: number; step: number; drift: number }
export interface Plant { height: number; stems: { d: string; step: number; main: boolean }[]; leaves: Leaf[]; fruits: { at: Point; step: number }[]; blooms: { at: Point; step: number; size: number }[] }

function random(seed: string) {
  let h = 2166136261; for (const c of seed.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let z = Math.imul(h ^ (h >>> 15), 1 | h); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
}
const f = (n: number) => +n.toFixed(2);
/** Rounds the corners of a walk along lattice edges. */
function curve(p: Point[]) {
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${f(p[i][0])} ${f(p[i][1])} ${f((p[i][0] + p[i + 1][0]) / 2)} ${f((p[i][1] + p[i + 1][1]) / 2)}`;
  const e = p[p.length - 1]; return `${d}L${f(e[0])} ${f(e[1])}`;
}
/** The first `steps` steps of a walk, ending part-way along an edge when `steps` is fractional. */
function take(p: Point[], steps: number): Point[] {
  const n = Math.min(p.length - 1, Math.floor(steps)), out = p.slice(0, n + 1), part = steps - n;
  if (n < p.length - 1 && part > 0.01) out.push([p[n][0] + (p[n + 1][0] - p[n][0]) * part, p[n][1] + (p[n + 1][1] - p[n][1]) * part]);
  return out;
}

export function growPlant(seed: string, kind: Kind, progress: number, bloom: boolean, rows = 14): Plant {
  const rand = random(seed), height = rows * C, grown = Math.max(0.6, Math.min(1, progress) * rows);
  const walk: Point[] = [[MID, height]], dirs: number[] = [];
  for (let i = 0, run = 0; i < rows; i++) {
    const [x, y] = walk[i], last = dirs[i - 1] ?? 0;
    let dir = rand() < 0.5 ? -1 : 1;
    if (run >= 2 && dir === last) dir = -dir;
    if (Math.abs(x - MID) >= 2 * C) dir = x > MID ? -1 : 1;
    run = dir === last ? run + 1 : 1; dirs.push(dir); walk.push([x + dir * C, y - C]);
  }
  const out: Plant = { height, stems: [], leaves: [], fruits: [], blooms: [] };
  // Fair Launch gives everyone the same terms, so its plant is two equal, mirrored stems.
  for (const side of kind === "fair" ? [1, -1] : [1]) {
    const m = ([x, y]: Point): Point => [MID + (x - MID) * side, y];
    out.stems.push({ d: curve(take(walk, grown).map(m)), step: 0, main: true });
    const r = random(`${seed}:growth`); // the same draw for both sides
    for (let i = 1; i < rows; i++) {
      const roll = r(), size = 9 + r() * 5, len = 1 + Math.floor(r() * 3), drift = r(), away = -dirs[i];
      if (i > grown) continue;
      const here = walk[i];
      if (roll < 0.5 && i > 1 && i < rows - 1) {
        const branch: Point[] = [here];
        for (let k = 0; k < len; k++) { const [x, y] = branch[k]; if (y - C < C) break; branch.push([x + away * C, y - C]); }
        const shown = take(branch, grown - i);
        if (shown.length < 2) continue;
        out.stems.push({ d: curve(shown.map(m)), step: i, main: false });
        for (let k = 1; k < shown.length; k++) out.leaves.push({ at: m(shown[k]), angle: away * side > 0 ? (k % 2 ? 8 : -78) : (k % 2 ? 172 : -102), size: size * 0.85, step: i + k, drift });
        const end = shown[shown.length - 1];
        if (bloom && (roll < 0.24 || len === 3)) out.blooms.push({ at: m(end), step: i + len, size: 5.5 });
        else if (kind === "taxed") out.fruits.push({ at: m([end[0], end[1] + 4]), step: i + len });
      } else out.leaves.push({ at: m(here), angle: away * side > 0 ? -28 : -152, size, step: i, drift });
    }
    const tip = take(walk, grown).at(-1)!;
    if (bloom) out.blooms.push({ at: m([tip[0], Math.max(tip[1], 9)]), step: rows, size: 9 });
    else for (const a of [-60, -120]) out.leaves.push({ at: m(tip), angle: a, size: 7, step: grown, drift: 0.5 });
  }
  return out;
}
