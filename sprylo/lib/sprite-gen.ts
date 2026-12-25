import { TEMPLATES, type TemplateName } from "./sprites";
import type { Category, Sprite } from "./types";

/** FNV-1a: small, stable across runtimes. */
export function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 seeded PRNG. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYWORDS: [RegExp, TemplateName][] = [
  [/\b(frogs?|toads?|pond|ribbit|tadpole)\b/, "frog"],
  [/\b(cats?|kitty|kitten|mochi|meow|lion|tiger)\b/, "cat"],
  [/\b(dogs?|puppy|pup|shiba|corgi|fox|wolf|bear|hound)\b/, "dog"],
  [/\b(ghosts?|boo|spooky|spirit|haunt\w*|phantom|jelly\w*|octopus)\b/, "ghost"],
  [/\b(rockets?|spaceship|shuttle|astronaut|thruster)\b/, "rocket"],
  [/\b(robots?|bots?|android|mech|computer|machine|ai)\b/, "robot"],
  [/\b(coffee|tea|teapot|kettle|mug|cup|latte|espresso|cocoa|brew|soup|ramen)\b/, "mug"],
  [/\b(burgers?|sandwich|pizza|snacks?|taco|bun|bread|toast|cookie|donut|cake|food|dumpling)\b/, "burger"],
  [/\b(moon|sun|planet|star|egg|potato|coin|cheese|lemon|orange|blob)\b/, "moon"],
];

const BY_CATEGORY: Partial<Record<Category, TemplateName[]>> = {
  robots: ["robot"],
  food: ["mug", "burger"],
  space: ["rocket", "moon"],
};

type Hat = "wizard" | "crown" | "party" | "leaf" | "bow" | "none";
const HATS: Record<Exclude<Hat, "none">, { colors: string[]; rows: string[] }> = {
  wizard: { colors: ["#6D5DF6", "#FFD84D"], rows: ["....01....", "...0000...", "...0010...", "..000000..", "0000000000"] },
  crown: { colors: ["#FFC93C", "#FF5D5D"], rows: ["0..00..0", "00.00.00", "00100100", "00000000"] },
  party: { colors: ["#FF7AB6", "#C8F560"], rows: ["...11...", "...00...", "..0110..", ".000000.", ".110011."] },
  leaf: { colors: ["#4FBF67", "#2E8B47"], rows: ["..00.00.", ".0010100", "...1....", "...1...."] },
  bow: { colors: ["#FF6B8B", "#C93F63"], rows: ["00....00", "00011000", "00.11.00"] },
};

function pickHat(text: string, rand: () => number): Hat {
  if (/\b(wizard|witch|magic\w*|spells?|mystic\w*|sorcerer)\b/.test(text)) return "wizard";
  if (/\b(king|queen|royal|sir|noble|knight|prince\w*)\b/.test(text)) return "crown";
  if (/\b(party|silly|clown|birthday|chaotic)\b/.test(text)) return "party";
  const options: Hat[] = ["none", "leaf", "bow", "none", "party"];
  return options[Math.floor(rand() * options.length)];
}

type Hsl = [number, number, number];
function toHsl(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function toHex([h, s, l]: Hsl): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

const letter = (i: number) => String.fromCharCode(97 + i);

/** Most common mid-tone color, used for tints around the sprite. */
export function mainColor(sprite: Sprite): string {
  const count = new Map<string, number>();
  for (const c of sprite.rows.join("")) if (c !== ".") count.set(c, (count.get(c) ?? 0) + 1);
  const ranked = [...count].sort((a, b) => b[1] - a[1]).map(([c]) => sprite.palette[c.charCodeAt(0) - 97]);
  return ranked.find((c) => { const l = toHsl(c)[2]; return l > 0.3 && l < 0.92; }) ?? ranked[0] ?? "#8B7CFF";
}

/** A symmetric little creature for ideas that match no template. */
function creature(rand: () => number): Sprite {
  const n = 16;
  const grid = Array.from({ length: n }, () => Array<string>(n).fill("."));
  const width = Array.from({ length: 12 }, (_, i) => {
    const curve = Math.sin(((i + 1.5) / 13) * Math.PI);
    return Math.max(2, Math.min(6, Math.round(curve * 5.4 + rand() * 1.6)));
  });
  width.forEach((w, i) => {
    for (let x = 0; x < w; x++) {
      const c = i > 6 && x < w - 2 && x < 3 ? "c" : "b";
      grid[i + 2][7 - x] = c;
      grid[i + 2][8 + x] = c;
    }
  });
  if (rand() > 0.4) for (const x of [4, 11]) grid[1][x] = grid[2][x] = grid[3][x] = "b"; // ears
  if (rand() > 0.5) for (const x of [1, 14]) grid[8][x] = grid[9][x] = "b"; // arms
  for (const x of [5, 6, 9, 10]) grid[14][x] = "b"; // feet
  const filled = grid.map((r) => [...r]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (filled[y][x] === "." && [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dy, dx]) => "bc".includes(filled[y + dy]?.[x + dx] ?? "#")))
        grid[y][x] = "a";
  const eye = 6 + Math.floor(rand() * 2);
  for (const x of [5, 10]) { grid[eye][x] = "a"; grid[eye - 1][x] = "d"; }
  grid[eye + 2][7] = grid[eye + 2][8] = "a";
  grid[eye + 1][4] = grid[eye + 1][11] = "e";
  const hue = Math.floor(rand() * 360);
  return {
    bg: toHex([hue, 0.8, 0.95]),
    palette: [toHex([hue, 0.35, 0.13]), toHex([hue, 0.72, 0.64]), toHex([hue, 0.8, 0.82]), "#FFFFFF", "#FF9BB5"],
    rows: grid.map((r) => r.join("")),
  };
}

function shiftHue(sprite: Sprite, degrees: number): Sprite {
  const shift = (hex: string) => {
    const [h, s, l] = toHsl(hex);
    return l < 0.2 || l > 0.97 || s < 0.08 ? hex : toHex([(h + degrees + 360) % 360, s, l]);
  };
  return { ...sprite, bg: shift(sprite.bg), palette: sprite.palette.map(shift) };
}

export type SpriteInput = { name: string; description?: string; category?: Category; variant?: number };

/** Same input, same sprite. Bump `variant` to redraw. */
export function generateSprite({ name, description = "", category, variant = 0 }: SpriteInput): Sprite {
  const rand = rng(hash(`${name.trim().toLowerCase()}#${variant}`));
  const text = `${name} ${description}`.toLowerCase();
  // The earliest mention wins, so "a cat riding a rocket" is a cat.
  const match = KEYWORDS.map(([re, t]) => ({ t, at: text.search(re) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at)[0]?.t;
  const pool = category ? BY_CATEGORY[category] : undefined;
  const template = match ?? (pool ? pool[Math.floor(rand() * pool.length)] : undefined);

  let base: Sprite = template ? TEMPLATES[template] : creature(rand);
  if (template) {
    // The first drawing stays near natural colors; redraws explore further.
    const degrees = variant === 0 ? rand() * 30 - 15 : 40 + ((variant * 67 + rand() * 40) % 280);
    base = shiftHue(base, degrees);
  }

  // Place on a 20x20 canvas so there is room for a hat.
  const size = 20;
  const grid = Array.from({ length: size }, () => Array<string>(size).fill("."));
  const top = base.rows.findIndex((r) => /[^.]/.test(r));
  const hat = pickHat(text, rand);
  base.rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== ".") grid[y + 3 - (hat === "none" ? 1 : 0)][x + 2] = c;
  }));
  const palette = [...base.palette];
  if (hat !== "none") {
    const { colors, rows } = HATS[hat];
    const offset = palette.length;
    palette.push(...colors);
    const startY = Math.max(0, top + 4 - rows.length);
    const startX = (size - rows[0].length) / 2;
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c !== ".") grid[startY + y][startX + x] = letter(offset + Number(c));
    }));
  }
  return { bg: base.bg, palette, rows: grid.map((r) => r.join("")) };
}

/** Horizontal runs of one color, for compact SVG output. */
export function spriteRuns(sprite: Sprite) {
  const runs: { x: number; y: number; w: number; fill: string }[] = [];
  sprite.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      if (row[x] !== ".") runs.push({ x, y, w: end - x, fill: sprite.palette[row.charCodeAt(x) - 97] });
      x = end;
    }
  });
  return runs;
}
