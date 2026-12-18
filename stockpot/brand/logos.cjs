// Logo options for Stockpot. node logos.cjs -> logos/sheet.png and one SVG per option.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const G = "#0f6352", G2 = "#16876f", INK = "#16201b", GOLD = "#e0a412", BLUE = "#3f63b8", RED = "#cc5a2e";

// A: flat pot with three coins sitting on top
const A = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <circle cx="42" cy="44" r="13" fill="${GOLD}"/><circle cx="62" cy="36" r="14" fill="${BLUE}"/><circle cx="80" cy="46" r="12" fill="${RED}"/>
  <rect x="14" y="52" width="92" height="9" rx="4.5" fill="${INK}"/>
  <path d="M22 61 H98 L92 96 Q90 104 82 104 H38 Q30 104 28 96 Z" fill="${G}"/>
  <path d="M22 68 C10 68 10 84 22 84" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
  <path d="M98 68 C110 68 110 84 98 84" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
</svg>`;

// B: pot whose steam is a rising price line
const B = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <path d="M30 44 L46 30 L58 38 L82 14" fill="none" stroke="${G2}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M70 14 H82 V26" fill="none" stroke="${G2}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="14" y="54" width="92" height="9" rx="4.5" fill="${INK}"/>
  <path d="M22 63 H98 L92 98 Q90 106 82 106 H38 Q30 106 28 98 Z" fill="${G}"/>
  <path d="M22 70 C10 70 10 86 22 86" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
  <path d="M98 70 C110 70 110 86 98 86" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
</svg>`;

// C: rounded green tile, white pot, gold coin dropping in
const C = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect width="120" height="120" rx="30" fill="${G}"/>
  <circle cx="60" cy="34" r="12" fill="${GOLD}"/><rect x="55" y="29" width="10" height="10" rx="2" fill="${G}" opacity=".0"/>
  <text x="60" y="39.5" text-anchor="middle" font-family="Inter Display, Inter" font-weight="900" font-size="15" fill="${INK}">$</text>
  <rect x="22" y="54" width="76" height="8" rx="4" fill="#fff"/>
  <path d="M29 62 H91 L86 90 Q84 98 76 98 H44 Q36 98 34 90 Z" fill="#fff"/>
  <path d="M29 68 C19 68 19 82 29 82 M91 68 C101 68 101 82 91 82" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
</svg>`;

// D: "S" monogram built from a stack of coins
const D = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect width="120" height="120" rx="30" fill="#fff" stroke="${G}" stroke-width="0"/>
  ${[[36, GOLD], [50, G2], [64, BLUE], [78, RED], [92, G]].map(([y, c], i) => {
    const x = i % 2 ? 66 : 54; return `<ellipse cx="${x}" cy="${y + 4}" rx="30" ry="9" fill="${INK}" opacity=".25"/><ellipse cx="${x}" cy="${y}" rx="30" ry="9" fill="${c}"/>`;
  }).join("")}
</svg>`;

const opts = { A, B, C, D };
const labels = { A: "A · Pot with coins", B: "B · Pot with rising chart", C: "C · App tile, coin dropping in", D: "D · Coin stack" };
(async () => {
  for (const [k, v] of Object.entries(opts)) fs.writeFileSync(path.join(__dirname, "logos", `${k}.svg`), v);
  const cells = Object.entries(opts).map(([k, v]) => `
    <div class="cell"><div class="big">${v}</div>
      <div class="row"><div class="sm">${v}</div><div class="xs">${v}</div><b>Stockpot</b></div>
      <p>${labels[k]}</p></div>`).join("");
  const html = `<html><head><style>
    body{margin:0;font-family:Inter;background:#fff;color:${INK}} .wrap{display:grid;grid-template-columns:repeat(4,1fr);gap:28px;padding:40px}
    .cell{border:1px solid #e7e3d8;border-radius:20px;padding:28px;display:flex;flex-direction:column;align-items:center;gap:18px}
    .big svg{width:180px;height:180px} .sm svg{width:36px;height:36px} .xs svg{width:20px;height:20px}
    .row{display:flex;align-items:center;gap:10px;font-size:20px} p{margin:0;font-weight:600}</style></head>
    <body><div class="wrap">${cells}</div></body></html>`;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 420 }, deviceScaleFactor: 2 });
  await p.setContent(html); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(__dirname, "logos", "sheet.png"), fullPage: true }); await b.close();
  console.log("ok");
})();
