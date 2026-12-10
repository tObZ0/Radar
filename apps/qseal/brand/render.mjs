// Renders Qseal social images (profile picture + banner) to public/brand/.
// Usage: node brand/render.mjs   (needs Playwright + Chromium, Inter and JetBrains Mono fonts)
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
// Playwright is resolved from the project or from the global install (NODE_PATH).
const { chromium } = createRequire(import.meta.url)("playwright");

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "brand");
mkdirSync(OUT, { recursive: true });

const INK = "#07090c";
const BTC = "#F7931A";
const Q = "#3BE3F0";

// 67 deterministic base-16 digits (the WOTS chain count) from a fixed hash, used for tick/bar lengths.
const hex = createHash("sha256").update("qseal/brand/v1").digest("hex") + createHash("sha256").update("qseal/brand/v1/b").digest("hex");
const DIGITS = Array.from({ length: 67 }, (_, i) => parseInt(hex[i], 16));

const mix = (t) => {
  const a = [0xf7, 0x93, 0x1a], b = [0x3b, 0xe3, 0xf0];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
};

const TEETH = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
  const r = i % 2 ? 13.6 : 15.6;
  return `${(16 + r * Math.cos(a)).toFixed(2)},${(16 + r * Math.sin(a)).toFixed(2)}`;
}).join(" ");

/** The seal mark on a 32-unit grid, placed at (cx,cy) with the given outer radius. */
function mark(id, cx, cy, radius) {
  const s = radius / 15.6;
  return `
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${BTC}"/><stop offset=".6" stop-color="#FFB347"/><stop offset="1" stop-color="${Q}"/>
  </linearGradient></defs>
  <g transform="translate(${cx - 16 * s} ${cy - 16 * s}) scale(${s})">
    <polygon points="${TEETH}" fill="url(#${id})"/>
    <circle cx="16" cy="16" r="12.3" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width=".22"/>
    <path d="M17.15 20.92A6.3 6.3 0 1 1 20.92 17.15" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>
    <rect x="18.8" y="18.8" width="5.4" height="5.4" rx="1.1" transform="rotate(45 21.5 21.5)" fill="${INK}"/>
    <rect x="20" y="20" width="3" height="3" rx=".55" transform="rotate(45 21.5 21.5)" fill="${Q}"/>
  </g>`;
}

/** Ring of 67 ticks (one per hash chain), lengths from DIGITS, orange to cyan around the circle. */
function ring(cx, cy, r0, maxLen, width, opacity = 1) {
  return DIGITS.map((d, i) => {
    const a = (i / 67) * Math.PI * 2 - Math.PI / 2;
    const len = maxLen * (0.28 + (0.72 * d) / 15);
    const x1 = cx + r0 * Math.cos(a), y1 = cy + r0 * Math.sin(a);
    const x2 = cx + (r0 + len) * Math.cos(a), y2 = cy + (r0 + len) * Math.sin(a);
    const t = 1 - Math.abs(1 - (2 * i) / 67);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${mix(t)}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"/>`;
  }).join("");
}

function circle(cx, cy, r, stroke, w, extra = "") {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
}

// ---------- Profile picture: 1000x1000, everything inside the circular crop ----------
const pfp = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">
  <defs>
    <radialGradient id="pg" cx="50%" cy="50%" r="55%">
      <stop offset="0" stop-color="#1a1207"/><stop offset=".55" stop-color="#0b0d11"/><stop offset="1" stop-color="${INK}"/>
    </radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset=".55" stop-color="${BTC}" stop-opacity=".22"/><stop offset="1" stop-color="${BTC}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1000" height="1000" fill="url(#pg)"/>
  <circle cx="500" cy="500" r="400" fill="url(#halo)"/>
  ${circle(500, 500, 432, "#ffffff", 1.5, 'stroke-opacity=".08"')}
  ${ring(500, 500, 352, 62, 7)}
  ${circle(500, 500, 338, Q, 2, 'stroke-opacity=".25" stroke-dasharray="2 10"')}
  ${mark("pm", 500, 500, 300)}
</svg>`;

// ---------- Banner: 1500x500 (X/Twitter header). Bottom-left kept clear for the avatar overlap. ----------
const hexRows = Array.from({ length: 14 }, (_, r) =>
  createHash("sha256").update(`row${r}`).digest("hex") + createHash("sha256").update(`row${r}b`).digest("hex"));
const field = hexRows.map((row, r) =>
  `<text x="-20" y="${22 + r * 36}" font-family="JetBrains Mono" font-size="15" letter-spacing="6" fill="#ffffff" fill-opacity="${(0.025 + (r % 3) * 0.008).toFixed(3)}">${row}</text>`).join("");

const RX = 1215, RY = 250;
const chain = DIGITS.map((d, i) => {
  const x = 100 + i * 8.1, h = 6 + d * 2.4;
  return `<rect x="${x.toFixed(1)}" y="${(372 - h).toFixed(1)}" width="4.2" height="${h.toFixed(1)}" rx="1.5" fill="${mix(i / 66)}" opacity=".85"/>`;
}).join("");

const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500" viewBox="0 0 1500 500">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${INK}"/><stop offset=".6" stop-color="#0a0d12"/><stop offset="1" stop-color="#0d1317"/>
    </linearGradient>
    <radialGradient id="glowO" cx="${RX}" cy="${RY}" r="360" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${BTC}" stop-opacity=".22"/><stop offset="1" stop-color="${BTC}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowQ" cx="1500" cy="500" r="520" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${Q}" stop-opacity=".10"/><stop offset="1" stop-color="${Q}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hl" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${BTC}"/><stop offset=".55" stop-color="#FFB347"/><stop offset="1" stop-color="${Q}"/>
    </linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${INK}" stop-opacity=".2"/><stop offset=".55" stop-color="${INK}" stop-opacity=".85"/><stop offset="1" stop-color="${INK}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1500" height="500" fill="url(#bg)"/>
  ${field}
  <rect width="1500" height="500" fill="url(#glowQ)"/>
  <rect width="1500" height="500" fill="url(#glowO)"/>
  <rect x="60" y="70" width="760" height="330" fill="url(#fade)"/>

  <!-- rosette -->
  ${circle(RX, RY, 232, "#ffffff", 1, 'stroke-opacity=".08"')}
  ${circle(RX, RY, 300, "#ffffff", 1, 'stroke-opacity=".05" stroke-dasharray="1 9"')}
  ${ring(RX, RY, 182, 40, 4.5)}
  ${circle(RX, RY, 172, Q, 1.5, 'stroke-opacity=".3" stroke-dasharray="2 8"')}
  ${mark("bm", RX, RY, 152)}

  <!-- copy -->
  <text x="100" y="128" font-family="JetBrains Mono" font-size="15" font-weight="500" letter-spacing="3.5" fill="${Q}">POST-QUANTUM BITCOIN LAUNCHPAD · SOLANA</text>
  <text x="98" y="200" font-family="Inter Display, Inter" font-size="60" font-weight="600" letter-spacing="-1.8" fill="#eef2f5">Seal your coin for</text>
  <text x="98" y="268" font-family="Inter Display, Inter" font-size="60" font-weight="600" letter-spacing="-1.8" fill="url(#hl)">Bitcoin's quantum future.</text>
  <text x="100" y="312" font-family="Inter" font-size="19" fill="#8a96a3">Hash-based SHA-256 seals, fingerprinted on-chain at launch.</text>
  ${chain}
  <text x="100" y="402" font-family="JetBrains Mono" font-size="14" letter-spacing="2" fill="#5d6873">67 CHAINS · W=16 · SHA-256</text>

  <text x="672" y="371" font-family="JetBrains Mono" font-size="17" letter-spacing="2" fill="#c7cfd6">qseal.fun<tspan fill="#5d6873">  ·  </tspan><tspan fill="${BTC}">$QSEAL</tspan></text>
</svg>`;

writeFileSync(join(OUT, "qseal-pfp.svg"), pfp);
writeFileSync(join(OUT, "qseal-banner.svg"), banner);

const browser = await chromium.launch();
async function shot(svg, w, h, scale, file) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await page.setContent(`<html><body style="margin:0;background:${INK}">${svg}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.locator("svg").screenshot({ path: join(OUT, file) });
  await page.close();
}
await shot(pfp, 1000, 1000, 1, "qseal-pfp.png");
await shot(pfp, 1000, 1000, 0.4, "qseal-pfp-400.png");
await shot(banner, 1500, 500, 2, "qseal-banner.png");
await shot(banner, 1500, 500, 1, "qseal-banner-1500.png");
await browser.close();
console.log("wrote", OUT);
