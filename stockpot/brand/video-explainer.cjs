// "How Stockpot works" explainer: 31 s, 1920x1080 (landscape), same style as how-it-works.mp4.
// Usage (from this folder): node video-explainer.cjs  -> stockpot-explainer.mp4
// Each frame is drawn as SVG in a headless browser, screenshotted, then encoded with ffmpeg.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const art = require("./art.cjs");

const FPS = 30;
const DURATION = 31;
const W = 1920, H = 1080;

// Everything below runs inside the page.
function scene() {
  const G = "#0b4a3d", G2 = "#16876f", INK = "#16201b", MUTE = "#6b7570", LINE = "#e7e3d8", SOFT = "#eef6f2", PAPER = "#f6f4ee", GOLD = "#e3a823";
  const FONT = "Inter Display, Inter";
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const out3 = (x) => 1 - (1 - x) ** 3;
  const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  const back = (x) => { const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
  const lerp = (a, b, x) => a + (b - a) * x;
  const txt = (x, y, size, weight, fill, s, extra = "") =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${s}</text>`;
  const shown = (t, a, b) => out3(seg(t, a, a + 0.5)) * (1 - inOut(seg(t, b - 0.45, b)));
  const arc = (a, b, lift, x) => {
    const cx = (a[0] + b[0]) / 2, cy = Math.min(a[1], b[1]) - lift, u = 1 - x;
    return [u * u * a[0] + 2 * u * x * cx + x * x * b[0], u * u * a[1] + 2 * u * x * cy + x * x * b[1]];
  };

  /** Left column: step label, title and a one-line explanation. */
  function heading(t, a, b, step, title, line1, line2 = "") {
    const v = shown(t, a, b), dy = (1 - out3(seg(t, a, a + 0.6))) * 30;
    const sub = out3(seg(t, a + 0.5, a + 1.1));
    return `<g opacity="${v}" transform="translate(0 ${dy})">
      ${txt(140, 330, 28, 800, G2, step, 'letter-spacing="6"')}
      ${txt(136, 430, 84, 900, INK, title, 'letter-spacing="-2"')}
      <g opacity="${sub}">${txt(140, 510, 34, 500, MUTE, line1)}${line2 ? txt(140, 556, 34, 500, MUTE, line2) : ""}</g>
    </g>`;
  }

  // 0 – 3.6  intro
  function intro(t) {
    const v = 1 - inOut(seg(t, 3.2, 3.6));
    if (v <= 0) return "";
    const y = lerp(-500, 0, back(seg(t, 0.1, 0.9)));
    const fill = out3(seg(t, 0.7, 2.2)) * 50;
    const w1 = out3(seg(t, 1.2, 1.8)), w2 = out3(seg(t, 1.7, 2.3));
    return `<g opacity="${v}">
      <g transform="translate(0 ${y})">${pot({ cx: 1380, rimY: 560, s: 1.6, seed: 9, heapCount: 50, rMin: 19, rMax: 26, dome: 1.1, id: "i", show: fill })}</g>
      <g opacity="${w1}" transform="translate(0 ${(1 - w1) * 24})">${txt(136, 540, 150, 900, G, "Stockpot", 'letter-spacing="-5"')}</g>
      <g opacity="${w2}" transform="translate(0 ${(1 - w2) * 18})">${txt(142, 620, 44, 600, MUTE, "How it works")}</g>
    </g>`;
  }

  // 3.6 – 8.2  01 launch on a bonding curve
  function launch(t) {
    const a = 3.6, b = 8.2, v = shown(t, a, b);
    if (v <= 0) return "";
    const pop = back(seg(t, a + 0.3, a + 0.9)), draw = inOut(seg(t, a + 0.9, a + 2.6));
    const X0 = 1040, X1 = 1780, Y0 = 860, Y1 = 520;
    const curve = (u) => [lerp(X0, X1, u), Y0 - (Y0 - Y1) * u ** 1.8];
    let d = "";
    for (let i = 0; i <= 60; i++) { const [x, y] = curve((i / 60) * draw); d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)} `; }
    const [dx, dy] = curve(draw);
    const chips = out3(seg(t, a + 2.4, a + 3.0));
    const tags = ["Fair bonding curve", "No presale", "Team tokens locked"];
    let cx = 140, chipSvg = "";
    tags.forEach((s) => { const w = s.length * 15 + 56; chipSvg += `<rect x="${cx}" y="640" width="${w}" height="58" rx="29" fill="${SOFT}"/>${txt(cx + w / 2, 678, 26, 700, G, s, 'text-anchor="middle"')}`; cx += w + 16; });
    return `<g opacity="${v}">
      ${heading(t, a, b, "01 · LAUNCH", "Launch a token", "Fixed supply, sold on a fair bonding curve.")}
      <g opacity="${chips}">${chipSvg}</g>
      <g transform="translate(1410 330) scale(${pop}) translate(-1410 -330)">${coin(1410, 330, 100, "$RELAY", 0, 0.92, 0)}</g>
      <path d="M${X0} ${Y0} H${X1}" stroke="${LINE}" stroke-width="3"/>
      <path d="${d}" fill="none" stroke="${G2}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
      ${draw > 0 ? `<circle cx="${dx}" cy="${dy}" r="14" fill="${G2}" stroke="#fff" stroke-width="5"/>` : ""}
      ${txt(X0, Y0 + 50, 24, 600, MUTE, "supply sold →")}${txt(X1, Y1 - 30, 24, 600, MUTE, "price", 'text-anchor="end"')}
    </g>`;
  }

  // 8.2 – 13.2  02 trades fill the pot
  function fees(t) {
    const a = 8.2, b = 13.2, v = shown(t, a, b);
    if (v <= 0) return "";
    const trades = [["Buy", "0.42"], ["Buy", "1.10"], ["Sell", "0.25"], ["Buy", "0.80"]];
    let rows = "", drops = "", potEth = 0;
    trades.forEach(([side, amt], i) => {
      const t0 = a + 0.6 + i * 0.55, p = out3(seg(t, t0, t0 + 0.35)), y = 300 + i * 96;
      rows += `<g opacity="${p}" transform="translate(${(1 - p) * -40} 0)">
        <rect x="1000" y="${y}" width="360" height="76" rx="18" fill="${PAPER}"/>
        ${txt(1030, y + 49, 30, 800, side === "Buy" ? G2 : "#cc5a2e", side)}
        ${txt(1332, y + 49, 30, 700, INK, `${amt} ETH`, 'text-anchor="end"')}
      </g>`;
      const f = seg(t, t0 + 0.3, t0 + 1.0);
      if (f > 0 && f < 1) {
        const [px, py] = arc([1360, y + 38], [1640, 560], 130, inOut(f));
        drops += `<g opacity="${1 - seg(f, 0.85, 1)}"><circle cx="${px}" cy="${py}" r="28" fill="${GOLD}"/>${txt(px, py + 9, 22, 800, INK, "½%", 'text-anchor="middle"')}</g>`;
      }
      potEth += Number(amt) * 0.005 * (f >= 1 ? 1 : seg(f, 0.85, 1));
    });
    const split = out3(seg(t, a + 3.0, a + 3.5));
    return `<g opacity="${v}">
      ${heading(t, a, b, "02 · FEES", "Trades fill the pot", "Every trade pays a 1% fee.", "Half of it goes into the token's pot.")}
      ${rows}
      ${pot({ cx: 1640, rimY: 600, s: 0.9, seed: 4, heapCount: 34, rMin: 17, rMax: 23, dome: 1.0, id: "f", show: Math.min(34, (potEth / 0.0128) * 34) })}
      ${txt(1640, 820, 40, 900, G, `${potEth.toFixed(4)} ETH`, 'text-anchor="middle"')}
      <g opacity="${split}">
        <rect x="140" y="640" width="640" height="26" rx="13" fill="${LINE}"/>
        <rect x="140" y="640" width="320" height="26" rx="13" fill="${G2}"/>
        ${txt(140, 712, 26, 700, G, "50% → holders' pot")}${txt(780, 712, 26, 600, MUTE, "other 50% → project &amp; protocol", 'text-anchor="end"')}
      </g>
    </g>`;
  }

  // 13.2 – 19  03 loyalty: ranked by the lowest balance held in the hour
  function loyalty(t) {
    const a = 13.2, b = 19, v = shown(t, a, b);
    if (v <= 0) return "";
    const p = seg(t, a + 0.7, a + 3.4); // progress through "the hour"
    const X0 = 1000, X1 = 1760;
    // balance over the hour (0..1 of the hour) -> fraction of max
    const holders = [
      { name: "Holder A", fn: () => 0.8, color: G2 },
      { name: "Holder B", fn: (u) => (u < 0.45 ? 0.62 : 0.34), color: "#3f63b8" },
      { name: "Sniper", fn: (u) => (u < 0.92 ? 0 : 0.9), color: "#cc5a2e" },
    ];
    let svg = "";
    holders.forEach((h, i) => {
      const top = 260 + i * 170, base = top + 120;
      let d = "";
      for (let k = 0; k <= 80; k++) {
        const u = (k / 80) * p, x = lerp(X0, X1, u), y = base - h.fn(u) * 110;
        d += `${k ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)} `;
      }
      const done = seg(t, a + 3.5, a + 3.9);
      const low = Math.min(...Array.from({ length: 101 }, (_, k) => h.fn(k / 100)));
      const lowY = base - low * 110;
      svg += `
        ${txt(X0 - 24, top + 40, 26, 800, INK, h.name, 'text-anchor="end"')}
        <path d="M${X0} ${base} H${X1}" stroke="${LINE}" stroke-width="2"/>
        <path d="${d}" fill="none" stroke="${h.color}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
        <g opacity="${done}">
          <path d="M${X0} ${lowY} H${X1}" stroke="${h.color}" stroke-width="2" stroke-dasharray="8 8"/>
          ${txt(X1 + 20, lowY + 9, 26, 800, h.color, i === 2 ? "weight 0" : "counts")}
        </g>`;
    });
    const clock = txt(X1, 230, 24, 700, MUTE, `${String(Math.floor(p * 60)).padStart(2, "0")} min`, 'text-anchor="end" font-variant-numeric="tabular-nums"');
    return `<g opacity="${v}">
      ${heading(t, a, b, "03 · LOYALTY", "Holding counts", "Ranked by the lowest balance held", "over the hour. Snipers earn nothing.")}
      ${clock}${svg}
    </g>`;
  }

  // 19 – 24.4  04 paid in ZEC, privately
  function payout(t) {
    const a = 19, b = 24.4, v = shown(t, a, b);
    if (v <= 0) return "";
    const fire = a + 1.0;
    const rows = ["zs1 ••••••••", "u1 •••••••••", "zs1 ••••••••", "u1 •••••••••"];
    let rowSvg = "", flying = "";
    rows.forEach((addr, i) => {
      const y = 250 + i * 118, hit = fire + 0.3 + i * 0.3, lit = out3(seg(t, hit + 0.45, hit + 0.75));
      rowSvg += `<rect x="1300" y="${y}" width="500" height="96" rx="20" fill="${lit > 0.5 ? SOFT : PAPER}"/>
        <g transform="translate(1336 ${y + 30})"><rect x="0" y="14" width="26" height="22" rx="5" fill="${lit > 0.5 ? G2 : MUTE}"/><path d="M5 14 v-5 a8 8 0 0 1 16 0 v5" fill="none" stroke="${lit > 0.5 ? G2 : MUTE}" stroke-width="4"/></g>
        ${txt(1384, y + 60, 30, 700, INK, addr)}
        <g opacity="${lit}">${txt(1772, y + 60, 26, 800, G2, "ZEC · shielded", 'text-anchor="end"')}</g>`;
      const f = seg(t, hit, hit + 0.55);
      if (f > 0 && f < 1) { const [px, py] = arc([1040, 560], [1320, y + 48], 150, inOut(f)); flying += coin(px, py, 32, "ZEC", i + 1, 0.9, 0); }
    });
    return `<g opacity="${v}">
      ${heading(t, a, b, "04 · PAYOUT", "Paid in ZEC, privately", "Every hour, the top 100 holders are paid", "to shielded Zcash addresses.")}
      <g opacity="${out3(seg(t, a + 3.2, a + 3.7))}">${txt(140, 650, 30, 700, G, "Recipient and amount stay off the public ledger.")}</g>
      ${pot({ cx: 1040, rimY: 620, s: 0.85, seed: 7, heapCount: 34, rMin: 17, rMax: 23, dome: 1.0, id: "p", show: lerp(34, 6, seg(t, fire, fire + 1.8)) })}
      ${rowSvg}${flying}
    </g>`;
  }

  // 24.4 – 28  05 add your shielded address
  function register(t) {
    const a = 24.4, b = 28, v = shown(t, a, b);
    if (v <= 0) return "";
    const full = "u1qz7m4xk2a9p0f6…";
    const typed = full.slice(0, Math.round(full.length * seg(t, a + 0.6, a + 1.8)));
    const saved = out3(seg(t, a + 2.1, a + 2.4));
    const caret = Math.floor(t * 2) % 2 && saved < 0.5 ? `<rect x="${1056 + typed.length * 19}" y="446" width="3" height="40" fill="${INK}"/>` : "";
    return `<g opacity="${v}">
      ${heading(t, a, b, "05 · REWARDS", "Add your address", "Enter a shielded Zcash address once", "at stockpott.xyz/rewards.")}
      <rect x="980" y="300" width="800" height="440" rx="28" fill="#fffdf8" stroke="${LINE}" stroke-width="2"/>
      ${txt(1030, 370, 34, 800, INK, "Your ZEC rewards")}
      ${txt(1030, 420, 22, 600, MUTE, "Zcash shielded address")}
      <rect x="1030" y="436" width="700" height="60" rx="14" fill="${PAPER}" stroke="${LINE}"/>
      ${txt(1052, 476, 30, 600, INK, typed, 'font-family="ui-monospace, monospace"')}${caret}
      <rect x="1030" y="526" width="230" height="60" rx="30" fill="${saved > 0.5 ? G2 : G}"/>
      ${txt(1145, 565, 24, 800, "#fff", saved > 0.5 ? "Saved ✓" : "Save address", 'text-anchor="middle"')}
      <rect x="1030" y="620" width="700" height="82" rx="16" fill="${SOFT}"/>
      ${txt(1056, 656, 22, 800, G, "We never ask for a seed phrase or private key.")}
      ${txt(1056, 686, 20, 600, MUTE, "Only a receiving address, encrypted in your browser.")}
    </g>`;
  }

  // 28 – 31  end card
  function outro(t) {
    const a = 28, v = out3(seg(t, a, a + 0.5));
    if (v <= 0) return "";
    const fill = out3(seg(t, a + 0.2, a + 1.3)) * 50;
    const l1 = out3(seg(t, a + 0.6, a + 1.1)), l2 = out3(seg(t, a + 1.1, a + 1.6));
    return `<g opacity="${v}">
      ${pot({ cx: 1420, rimY: 560, s: 1.5, seed: 9, heapCount: 50, rMin: 19, rMax: 26, dome: 1.1, id: "o", show: fill })}
      <g opacity="${l1}" transform="translate(0 ${(1 - l1) * 20})">
        ${txt(136, 430, 78, 900, INK, "Launch a token.", 'letter-spacing="-2"')}
        ${txt(136, 520, 78, 900, INK, "Fill its pot.", 'letter-spacing="-2"')}
        ${txt(136, 610, 58, 900, G, "Loyal holders get ZEC,", 'letter-spacing="-1.5"')}
        ${txt(136, 680, 58, 900, G, "paid privately.", 'letter-spacing="-1.5"')}
      </g>
      <g opacity="${l2}">${txt(140, 780, 36, 800, G, "stockpott.xyz")}</g>
    </g>`;
  }

  window.render = (t) => {
    const grid = Array.from({ length: 22 }, (_, i) => `<path d="M${i * 90} 0 V1080"/>`).join("") + Array.from({ length: 13 }, (_, i) => `<path d="M0 ${i * 90} H1920"/>`).join("");
    const ill = t > 8.2 && t < 24.4 ? 1 : 0;
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
      <rect width="1920" height="1080" fill="#fff"/>
      <g stroke="${G}" stroke-opacity=".045">${grid}</g>
      ${intro(t)}${launch(t)}${fees(t)}${loyalty(t)}${payout(t)}${register(t)}${outro(t)}
      <g opacity="${ill * 0.8}">${txt(960, 1040, 22, 600, MUTE, "Illustrative example", 'text-anchor="middle"')}</g>
    </svg>`;
  };
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stockpot-explainer-"));
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0"></body></html>`);
  const lib = `const TONES = ${JSON.stringify(art.TONES)}; const TICKERS = ${JSON.stringify(art.TICKERS)};
    ${art.rng.toString()} ${art.coin.toString()} ${art.pot.toString()} (${scene.toString()})();`;
  await page.addScriptTag({ content: lib });
  await page.evaluate(() => document.fonts.load("900 40px 'Inter Display'"));
  const stillsAt = (process.env.STILLS_AT || "").split(",").filter(Boolean).map(Number);
  const frames = process.env.STILLS_ONLY ? [] : Array.from({ length: FPS * DURATION }, (_, i) => i);
  for (const i of frames) {
    await page.evaluate((t) => window.render(t), i / FPS);
    await page.screenshot({ path: path.join(dir, `f${String(i).padStart(4, "0")}.png`) });
  }
  for (const s of stillsAt) {
    await page.evaluate((t) => window.render(t), s);
    await page.screenshot({ path: path.join(process.env.STILLS || dir, `x-still-${s}.png`) });
  }
  await b.close();
  if (frames.length) {
    const outFile = path.join(__dirname, "stockpot-explainer.mp4");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "f%04d.png"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow", "-movflags", "+faststart", outFile]);
    console.log("wrote", outFile);
  }
  fs.rmSync(dir, { recursive: true });
})();
