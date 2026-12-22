// Three simple "we're live" options, 1600x900 each. Usage: node live-options.cjs -> live-a.png, live-b.png, live-c.png, live-options.png
const { chromium } = require("playwright");
const path = require("path");
const { pot, coin } = require("./art.cjs");
const F = "Inter Display, Inter";
const T = (x, y, s, w, f, str, ex = "") => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${F}" font-size="${s}" font-weight="${w}" fill="${f}" ${ex}>${str}</text>`;
const wrap = (body, bg = "#fff") => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="${bg}"/>${body}</svg>`;

// A: type only
const A = wrap(`
  <circle cx="634" cy="312" r="14" fill="#16876f"/><circle cx="634" cy="312" r="26" fill="#16876f" opacity=".2"/>
  ${T(820, 330, 40, 800, "#16876f", "NOW LIVE", 'letter-spacing="8"')}
  ${T(800, 520, 170, 900, "#16201b", "We're live.", 'letter-spacing="-5"')}
  ${T(800, 630, 54, 800, "#0b4a3d", "stockpott.xyz")}`);

// B: dark green, one coin
const B = wrap(`
  ${coin(800, 330, 110, "LIVE", 1, 0.92, -8)}
  ${T(800, 600, 120, 900, "#ffffff", "stockpott.xyz", 'letter-spacing="-3"')}
  ${T(800, 676, 36, 600, "#9fd3bf", "The website is live")}`, "#0b4a3d");

// C: pot left, text right
const C = wrap(`
  ${pot({ cx: 470, rimY: 420, s: 1.0, seed: 9, heapCount: 40, rMin: 17, rMax: 22, dome: 1.1, id: "c" })}
  <text x="760" y="420" font-family="${F}" font-size="110" font-weight="900" letter-spacing="-3" fill="#16201b">Now live.</text>
  <text x="764" y="500" font-family="${F}" font-size="52" font-weight="800" fill="#16876f">stockpott.xyz</text>`);

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  for (const [n, s] of [["a", A], ["b", B], ["c", C]]) {
    await p.setContent(`<html><body style="margin:0">${s}</body></html>`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(__dirname, `live-${n}.png`) });
  }
  await p.setViewportSize({ width: 1700, height: 660 });
  await p.setContent(`<html><body style="margin:0;padding:30px;background:#e9e6de;display:grid;grid-template-columns:repeat(3,1fr);gap:24px;font:700 22px Inter">
    ${["a", "b", "c"].map((n) => `<div><img src="file://${path.join(__dirname, `live-${n}.png`)}" style="width:100%;border-radius:10px;display:block"><p>${n.toUpperCase()}</p></div>`).join("")}</body></html>`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(__dirname, "live-options.png") });
  await b.close();
  console.log("ok");
})();
