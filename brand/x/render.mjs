// Renders the Runelens X (Twitter) kit to PNG with headless Chromium.
//   node brand/x/render.mjs        -> brand/x/out/*.png
// Everything is drawn from the site's own identity: the ring mark, the Elder
// Futhark glyph set, Geist, and the charcoal/gold palette. No figures appear
// on any asset, so nothing here can go stale or overstate the product.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
// Uses a global Playwright if there is one (run with NODE_PATH="$(npm root -g)"),
// else the web app's e2e copy (after `pnpm --filter @rune/web exec playwright install chromium`).
const load = () => {
  try { return createRequire(import.meta.url)("playwright"); }
  catch { return createRequire(join(root, "apps/web/package.json"))("@playwright/test"); }
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const out = join(here, "out");
mkdirSync(out, { recursive: true });

const C = {
  bg: "#0e0e10", surface: "#141416", line: "#25252a", lineStrong: "#323238",
  ink: "#e8e6e1", muted: "#a19e97", faint: "#6e6c67", accent: "#c9a24a",
};

// Same strokes as apps/web/src/components/brand.tsx (10×16 grid).
const brandSrc = readFileSync(join(root, "apps/web/src/components/brand.tsx"), "utf8");
const GLYPHS = Object.fromEntries(
  [...brandSrc.matchAll(/^\s+(\w+): \{ rune: "(.)", meaning: "([^"]+)", d: "([^"]+)" \}/gm)].map((m) => [m[1], { rune: m[2], meaning: m[3], d: m[4] }]),
);
const names = Object.keys(GLYPHS);
if (names.length < 20) throw new Error(`expected the Elder Futhark set in brand.tsx, found ${names.length}`);

const font = (f) => pathToFileURL(join(root, "apps/web/src/assets/og", f)).href;
const css = `
@font-face { font-family: Geist; font-weight: 400; src: url(${font("Geist-Regular.ttf")}); }
@font-face { font-family: Geist; font-weight: 600; src: url(${font("Geist-SemiBold.ttf")}); }
@font-face { font-family: GeistMono; font-weight: 500; src: url(${font("GeistMono-Medium.ttf")}); }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { background: ${C.bg}; color: ${C.ink}; font-family: Geist, sans-serif; -webkit-font-smoothing: antialiased; }
.mono { font-family: GeistMono, monospace; text-transform: uppercase; letter-spacing: 0.14em; }
`;

const mark = (size, { ink = C.ink } = {}) => `
<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none">
  <path d="M28.216 11.554A13 13 0 1 1 20.446 3.784" stroke="${C.accent}" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="25.19" cy="6.81" r="1.9" fill="${C.accent}"/>
  <path d="M12.5 23V9l7 3.5-7 3.5 7.5 7" stroke="${ink}" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="1"/>
</svg>`;

const glyph = (name, size, color, sw = 1.6) =>
  `<svg width="${(size * 12) / 18}" height="${size}" viewBox="-1 -1 12 18" fill="none"><path d="${GLYPHS[name].d}" stroke="${color}" stroke-width="${sw}" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;

// 72-tick dial, matching the share cards.
const dial = (r, { cx = r, cy = r, color = C.lineStrong, major = C.faint, len = 10, majorLen = 18 } = {}) => {
  let s = "";
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const l = isMajor ? majorLen : len;
    const x1 = cx + Math.cos(a) * r, y1 = cy + Math.sin(a) * r;
    const x2 = cx + Math.cos(a) * (r - l), y2 = cy + Math.sin(a) * (r - l);
    s += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${isMajor ? major : color}" stroke-width="${isMajor ? 2 : 1.4}"/>`;
  }
  return s;
};

// A quiet field of glyphs on a grid, fading out toward one side.
const glyphField = ({ w, h, cell, size, color, fade }) => {
  let s = "";
  let k = 0;
  for (let y = cell / 2; y < h + cell; y += cell) {
    for (let x = cell / 2; x < w + cell; x += cell * 0.75) {
      const n = names[(k * 7 + Math.floor(y / cell) * 3) % names.length];
      k++;
      s += `<g transform="translate(${x - size / 3},${y - size / 2})">${glyph(n, size, color, 1.3)}</g>`;
    }
  }
  return `<svg width="${w}" height="${h}" style="position:absolute;inset:0;-webkit-mask-image:${fade}">${s.replace(/<svg /g, "<svg x=\"0\" y=\"0\" ")}</svg>`;
};

const eyebrow = (words, size = 18, color = C.faint) =>
  `<div class="mono" style="font-size:${size}px;color:${color}">${words.join(' <span style="color:' + C.accent + '">•</span> ')}</div>`;

const page = (w, h, body) => `<!doctype html><html><head><style>${css} body{width:${w}px;height:${h}px;position:relative;overflow:hidden}</style></head><body>${body}</body></html>`;

const assets = [];

// --- Profile picture, 400×400. X crops to a circle; keep the mark inside ~62%.
assets.push({
  file: "avatar-400.png", w: 400, h: 400,
  html: page(400, 400, `
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${mark(250)}</div>`),
});

// Large-format avatar for other platforms / future use.
assets.push({
  file: "avatar-1024.png", w: 1024, h: 1024,
  html: page(1024, 1024, `
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${mark(640)}</div>`),
});

// --- Header, 1500×500. The avatar overlaps the bottom-left on desktop and
// phones crop the top/bottom, so the content sits centre-right and mid-height.
assets.push({
  file: "header-1500x500.png", w: 1500, h: 500,
  html: page(1500, 500, `
    ${glyphField({ w: 1500, h: 500, cell: 64, size: 22, color: C.line, fade: "linear-gradient(90deg, rgba(0,0,0,.85), rgba(0,0,0,.25) 22%, transparent 32%)" })}
    <svg width="1500" height="500" style="position:absolute;inset:0">
      <g>${dial(232, { cx: 1270, cy: 250 })}</g>
      <circle cx="1270" cy="250" r="196" fill="none" stroke="${C.line}" />
    </svg>
    <div style="position:absolute;left:${1270 - 125}px;top:125px">${mark(250)}</div>
    <div style="position:absolute;left:460px;top:150px;width:520px">
      ${eyebrow(["Bitcoin Runes", "intelligence"])}
      <div style="font-size:64px;font-weight:600;letter-spacing:-0.035em;line-height:1.02;margin-top:22px">Read the runes<br/>before they move.</div>
      <div class="mono" style="font-size:17px;color:${C.muted};margin-top:28px;letter-spacing:0.1em">runelens.fun</div>
    </div>`),
});

// --- Launch post cards, 1600×900 (16:9 shows uncropped in the timeline).
const card = (file, { eyebrowWords, title, sub, rows, footer, hero }) => ({
  file, w: 1600, h: 900,
  html: page(1600, 900, `
    <div style="position:absolute;inset:0;border:1px solid ${C.line};margin:28px;border-radius:6px;background:${C.surface}"></div>
    <div style="position:absolute;left:100px;top:96px;display:flex;align-items:center;gap:18px">${mark(52)}<span style="font-size:30px;font-weight:600;letter-spacing:-0.02em">Runelens</span></div>
    <div style="position:absolute;left:100px;top:230px;width:${rows ? 640 : hero ? 900 : 1100}px">
      ${eyebrow(eyebrowWords, 19)}
      <div style="font-size:${rows ? 68 : hero ? 84 : 96}px;font-weight:600;letter-spacing:-0.035em;line-height:1.02;margin-top:26px">${title}</div>
      ${sub ? `<div style="font-size:28px;color:${C.muted};line-height:1.4;margin-top:30px;max-width:${rows ? 600 : hero ? 760 : 900}px">${sub}</div>` : ""}
    </div>
    ${hero ? `<svg width="1600" height="900" style="position:absolute;inset:0"><g>${dial(250, { cx: 1270, cy: 440 })}</g><circle cx="1270" cy="440" r="212" fill="none" stroke="${C.line}"/></svg>
    <div style="position:absolute;left:${1270 - 135}px;top:${440 - 135}px">${mark(270)}</div>` : ""}
    ${rows ? `<div style="position:absolute;left:820px;top:200px;width:680px;border-top:1px solid ${C.line}">${rows.map(([g, t, d]) => `
      <div style="display:flex;gap:28px;align-items:center;padding:22px 0;border-bottom:1px solid ${C.line}">
        <div style="width:30px;display:flex;justify-content:center">${glyph(g, 34, C.accent, 1.5)}</div>
        <div><div style="font-size:26px;font-weight:600;letter-spacing:-0.01em">${t}</div><div style="font-size:20px;color:${C.muted};margin-top:4px">${d}</div></div>
      </div>`).join("")}</div>` : ""}
    <div style="position:absolute;left:100px;right:100px;bottom:92px;display:flex;justify-content:space-between;align-items:center">
      ${eyebrow(footer, 17)}
      <div class="mono" style="font-size:17px;color:${C.muted};letter-spacing:0.1em">runelens.fun</div>
    </div>`),
});

assets.push(card("post-1-launch.png", {
  eyebrowWords: ["Now live", "Bitcoin Runes intelligence"],
  title: "Read the runes<br/>before they move.",
  sub: "Etchings, mints, transfers and the wallets behind them, indexed straight from Bitcoin blocks.",
  footer: ["Read from the blocks", "Nothing estimated", "No keys asked"],
  hero: true,
}));

assets.push(card("post-2-what-it-reads.png", {
  eyebrowWords: ["What it reads"],
  title: "One lens on<br/>every rune.",
  sub: "Every view traces back to its transaction.",
  rows: [
    ["kenaz", "Etching monitor", "New runes as they are etched, with their terms"],
    ["laguz", "Rune flow", "Where supply moves, block by block"],
    ["mannaz", "Wallet intelligence", "Holdings and behaviour, with the evidence for each label"],
    ["algiz", "Alerts & watchlists", "Get told when a rune or wallet you follow moves"],
    ["ansuz", "Explorer", "Every rune: supply, holders, mints and history"],
  ],
  footer: ["Smart money", "Watchlists", "Notes"],
}));

assets.push(card("post-3-principles.png", {
  eyebrowWords: ["How it works"],
  title: "Built on what<br/>the chain says.",
  sub: "If it isn't on-chain, Runelens doesn't make it up.",
  rows: [
    ["isa", "Read from the blocks", "Rune data is indexed from Bitcoin, not estimated"],
    ["tiwaz", "Unavailable means unavailable", "If a source is down, Runelens says so, never fills the gap"],
    ["othala", "No keys asked", "Watch any address. It never asks for a seed or private key"],
  ],
  footer: ["Free to use", "Open on the web"],
}));

const tmpDir = mkdtempSync(join(tmpdir(), "runelens-x-"));
const browser = await load().chromium.launch();
for (const a of assets) {
  const p = await browser.newPage({ viewport: { width: a.w, height: a.h }, deviceScaleFactor: 1 });
  // Load from a file:// page: fonts referenced by file:// URLs are blocked on about:blank.
  const tmp = join(tmpDir, a.file.replace(/\.png$/, ".html"));
  writeFileSync(tmp, a.html);
  await p.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
  const fonts = await p.evaluate(async () => { await Promise.all([...document.fonts].map((f) => f.load().catch(() => {}))); await document.fonts.ready; return [...document.fonts].map((f) => f.status); });
  if (fonts.some((st) => st !== "loaded")) throw new Error(`${a.file}: fonts did not load (${fonts})`);
  await p.screenshot({ path: join(out, a.file), type: "png" });
  await p.close();
  console.log("wrote", a.file, `${a.w}×${a.h}`);
}
await browser.close();
rmSync(tmpDir, { recursive: true, force: true });
