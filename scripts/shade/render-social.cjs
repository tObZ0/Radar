#!/usr/bin/env node
/**
 * Renders SHADE's X/Twitter profile picture and header banner from HTML/SVG sources, using the
 * app's own self-hosted fonts. Output: apps/shade/public/brand/
 *   x-avatar.png (400×400), x-avatar@2x.png (800×800)
 *   x-banner.png (1500×500), x-banner@2x.png (3000×1000)
 *   x-article-cover.png (1500×600), x-article-cover@2x.png (3000×1200) — 5:2, "How SHADE works"
 *   shade-mark.svg (vector mark)
 * Usage: node scripts/shade/render-social.cjs   (needs Playwright + Chromium)
 */
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../../apps/shade");
const out = path.join(root, "public/brand");
const font = (p) => "file://" + path.join(root, "node_modules", p);

const fonts = `
@font-face{font-family:IS;src:url(${font("@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2")})}
@font-face{font-family:IS;font-style:italic;src:url(${font("@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2")})}
@font-face{font-family:GS;font-weight:500;src:url(${font("geist/dist/fonts/geist-sans/Geist-Medium.woff2")})}
@font-face{font-family:GS;font-weight:600;src:url(${font("geist/dist/fonts/geist-sans/Geist-SemiBold.woff2")})}
@font-face{font-family:GS;font-weight:400;src:url(${font("geist/dist/fonts/geist-sans/Geist-Regular.woff2")})}
@font-face{font-family:GM;src:url(${font("geist/dist/fonts/geist-mono/GeistMono-Regular.woff2")})}`;

/** The eclipse mark (same geometry as components/brand/logo.tsx), viewBox 0 0 40 40. */
const mark = (id, { ring = true } = {}) => `
<defs>
  <linearGradient id="m${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#c9cbd0"/>
    <stop offset="0.6" stop-color="#7d8087"/><stop offset="1" stop-color="#e6e6e4"/>
  </linearGradient>
  <radialGradient id="g${id}" cx="0.3" cy="0.75" r="0.7">
    <stop offset="0" stop-color="#fff" stop-opacity="0.38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </radialGradient>
</defs>
<circle cx="20" cy="20" r="19.5" fill="url(#g${id})"/>
<circle cx="20" cy="20" r="15" fill="url(#m${id})"/>
<circle cx="23.4" cy="17.2" r="14.2" fill="#050506"/>
${ring ? `<circle cx="23.4" cy="17.2" r="14.2" fill="none" stroke="#fff" stroke-opacity="0.06" stroke-width="0.15"/>` : ""}`;

const grain = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`;
const base = (w, h, body, extraCss = "") => `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;background:#050506;overflow:hidden;-webkit-font-smoothing:antialiased}
.grain{position:absolute;inset:0;opacity:.05;background-image:url("data:image/svg+xml;utf8,${grain}")}
${extraCss}</style></head><body>${body}</body></html>`;

const avatar = base(
  400,
  400,
  `<div style="position:absolute;inset:0;background:radial-gradient(60% 60% at 42% 62%,rgba(255,255,255,.07),transparent 70%)"></div>
   <svg viewBox="0 0 40 40" style="position:absolute;left:62px;top:62px;width:276px;height:276px">${mark("a")}</svg>
   <div class="grain"></div>`,
);

const chips = [
  [905, 92, "0x9be…4a7f"],
  [1338, 120, "0xc21d…08b4"],
  [1372, 380, "0x7f3a…e1c9"],
  [930, 402, "0x41e0…5d2a"],
];
const banner = base(
  1500,
  500,
  `<div style="position:absolute;inset:0;background:radial-gradient(45% 80% at 78% 50%,rgba(255,255,255,.075),transparent 70%),radial-gradient(40% 60% at 10% 0%,rgba(255,255,255,.035),transparent 70%)"></div>
   ${[440, 330, 220].map((d, i) => `<div style="position:absolute;left:${1150 - d / 2}px;top:${250 - d / 2}px;width:${d}px;height:${d}px;border-radius:50%;border:1px solid rgba(235,235,240,${0.09 - i * 0.02})"></div>`).join("")}
   <svg viewBox="0 0 40 40" style="position:absolute;left:1050px;top:150px;width:200px;height:200px">${mark("b")}</svg>
   ${chips
     .map(
       ([x, y, t]) =>
         `<div style="position:absolute;left:${x}px;top:${y}px;font:12px GM;color:#ededee;background:rgba(28,28,32,.92);padding:7px 13px;border-radius:999px;box-shadow:0 0 0 1px rgba(235,235,240,.08),0 12px 24px -12px #000">${t}</div>`,
     )
     .join("")}
   <div style="position:absolute;left:1075px;top:366px;font:12px GM;color:#a9abb2;background:rgba(10,10,12,.85);padding:8px 14px;border-radius:999px;box-shadow:0 0 0 1px rgba(235,235,240,.1)">st:elysium:0x02…c4f9</div>
   <div style="position:absolute;left:110px;top:96px">
     <div style="font:500 13px GM;letter-spacing:.32em;color:#74767d;display:flex;align-items:center;gap:14px"><span style="width:34px;height:1px;background:#74767d"></span>STEALTH PAYMENTS · ELYSIUM</div>
     <div style="margin-top:26px;font:400 104px/0.92 IS;letter-spacing:-.02em;color:#ededee">Be paid.<br><em class="metal">Stay unseen.</em></div>
     <div style="margin-top:28px;font:400 21px GS;color:#a9abb2">One link. A fresh, unlinkable address for every payment.</div>
   </div>
   <div style="position:absolute;right:56px;bottom:34px;font:12px GM;letter-spacing:.18em;color:#4d4f55">ERC-5564 · NON-CUSTODIAL · NO SERVERS</div>
   <div class="grain"></div>`,
  `.metal{font-style:italic;background:linear-gradient(100deg,#8d9096 0%,#f6f6f4 24%,#a5a8ae 44%,#ffffff 60%,#8a8d93 80%,#ecebe7 100%);-webkit-background-clip:text;background-clip:text;color:transparent}`,
);

const steps = [
  ["01", "Derive", "Sign one message. Your browser creates a private spending key and viewing key.", "sig → (spend, view)"],
  ["02", "Share", "Post one payment link anywhere. It never changes and reveals nothing.", "st:elysium:0x‹S›‹V›"],
  ["03", "Get paid", "Each payer sends to a brand-new one-time address only you can open.", "P = S + H(r·V)·G"],
  ["04", "Collect", "Your viewing key finds your payments. Sweep them to any wallet.", "p = s + H(v·R)"],
];
const cover = base(
  1500,
  600,
  `<div style="position:absolute;inset:0;background:radial-gradient(40% 70% at 88% 8%,rgba(255,255,255,.07),transparent 70%),radial-gradient(35% 60% at 5% 100%,rgba(255,255,255,.035),transparent 70%)"></div>
   <svg viewBox="0 0 40 40" style="position:absolute;right:86px;top:58px;width:118px;height:118px">${mark("c")}</svg>
   <div style="position:absolute;left:86px;top:70px">
     <div style="font:500 13px GM;letter-spacing:.32em;color:#74767d;display:flex;align-items:center;gap:14px"><span style="width:34px;height:1px;background:#74767d"></span>SHADE · STEALTH PAYMENTS ON ELYSIUM</div>
     <div style="margin-top:20px;font:400 78px/1 IS;letter-spacing:-.015em;color:#ededee">How <em class="metal">SHADE</em> works</div>
   </div>
   <div style="position:absolute;left:86px;right:86px;top:262px;display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:rgba(235,235,240,.08);border-radius:22px;overflow:hidden;box-shadow:0 0 0 1px rgba(235,235,240,.07),0 40px 80px -40px #000">
     ${steps
       .map(
         ([n, t, b, c]) => `<div style="background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,0) 45%),#0f0f12;padding:28px 28px 26px">
           <div style="font:12px GM;color:#74767d">${n}</div>
           <div style="margin-top:22px;font:400 40px/1 IS;color:#ededee">${t}</div>
           <div style="margin-top:12px;font:400 15px/1.5 GS;color:#a9abb2;min-height:68px">${b}</div>
           <div style="margin-top:18px;display:inline-block;font:12px GM;color:#c9cbd0;background:#0a0a0c;padding:8px 11px;border-radius:9px;box-shadow:inset 0 0 0 1px rgba(235,235,240,.06)">${c}</div>
         </div>`,
       )
       .join("")}
   </div>
   <div style="position:absolute;left:86px;bottom:34px;font:12px GM;letter-spacing:.18em;color:#4d4f55">ERC-5564 · NON-CUSTODIAL · KEYS NEVER LEAVE YOUR BROWSER</div>
   <div style="position:absolute;right:86px;bottom:30px;font:500 15px GS;color:#a9abb2">shadeapp.xyz</div>
   <div class="grain"></div>`,
  `.metal{font-style:italic;background:linear-gradient(100deg,#8d9096 0%,#f6f6f4 24%,#a5a8ae 44%,#ffffff 60%,#8a8d93 80%,#ecebe7 100%);-webkit-background-clip:text;background-clip:text;color:transparent}`,
);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const shots = [
    ["x-avatar.png", avatar, 400, 400, 1],
    ["x-avatar@2x.png", avatar, 400, 400, 2],
    ["x-banner.png", banner, 1500, 500, 1],
    ["x-banner@2x.png", banner, 1500, 500, 2],
    ["x-article-cover.png", cover, 1500, 600, 1],
    ["x-article-cover@2x.png", cover, 1500, 600, 2],
  ];
  for (const [name, html, width, height, scale] of shots) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    const file = path.join(out, `.render-${name}.html`);
    fs.writeFileSync(file, html);
    await page.goto("file://" + file);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, name) });
    fs.unlinkSync(file);
    await page.close();
    console.log("wrote", path.join("apps/shade/public/brand", name));
  }
  await browser.close();
  fs.writeFileSync(path.join(out, "shade-mark.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${mark("s")}</svg>\n`);
  console.log("wrote apps/shade/public/brand/shade-mark.svg");
})();
