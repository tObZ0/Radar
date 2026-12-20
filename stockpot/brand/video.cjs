// "How Stockpot works": a 24 s, 1080x1080 motion graphic.
// Usage (from this folder): node video.cjs  -> how-it-works.mp4
// Each frame is drawn as SVG in a headless browser, screenshotted, then encoded with ffmpeg.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const art = require("./art.cjs");

const FPS = 30;
const DURATION = 24;
const W = 1080;

// Everything below runs inside the page.
function scene() {
  const G = "#0b4a3d", G2 = "#16876f", INK = "#16201b", MUTE = "#6b7570", LINE = "#e7e3d8";
  const SLOTS = [["NVDA", "#16876f", 40], ["TSLA", "#d69a12", 25], ["SPY", "#3f63b8", 20], ["ETH", "#cc5a2e", 15]];
  const FONT = "Inter Display, Inter";

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const out3 = (x) => 1 - (1 - x) ** 3;
  const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  const back = (x) => { const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
  const lerp = (a, b, x) => a + (b - a) * x;
  const txt = (x, y, size, weight, fill, s, extra = "") =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${s}</text>`;

  /** A scene's visibility: fades and lifts in at `a`, fades out at `b`. */
  const shown = (t, a, b) => out3(seg(t, a, a + 0.5)) * (1 - inOut(seg(t, b - 0.45, b)));

  function header(t, a, b, step, title) {
    const v = shown(t, a, b);
    const dy = (1 - out3(seg(t, a, a + 0.6))) * 30;
    return `<g opacity="${v}" transform="translate(0 ${dy})">
      ${txt(96, 150, 26, 800, G2, step, 'letter-spacing="6"')}
      ${txt(92, 238, 76, 900, INK, title, 'letter-spacing="-1"')}
    </g>`;
  }

  function footnote(opacity, s) {
    return `<g opacity="${opacity}">${txt(540, 1020, 22, 600, MUTE, s, 'text-anchor="middle"')}</g>`;
  }

  /** Point along a quadratic arc from a to b that bulges up by `lift`. */
  function arc(a, b, lift, x) {
    const cx = (a[0] + b[0]) / 2, cy = Math.min(a[1], b[1]) - lift;
    const u = 1 - x;
    return [u * u * a[0] + 2 * u * x * cx + x * x * b[0], u * u * a[1] + 2 * u * x * cy + x * x * b[1]];
  }

  // 0.0 – 3.4  intro: the pot drops in and fills
  function intro(t) {
    const v = 1 - inOut(seg(t, 3.0, 3.4));
    if (v <= 0) return "";
    const drop = back(seg(t, 0.1, 0.9));
    const y = lerp(-420, 0, drop);
    const fill = out3(seg(t, 0.7, 2.2)) * 48;
    const word = out3(seg(t, 1.3, 1.9)), sub = out3(seg(t, 1.8, 2.4));
    return `<g opacity="${v}">
      <g transform="translate(0 ${y})">${pot({ cx: 540, rimY: 470, s: 1.45, seed: 9, heapCount: 48, rMin: 19, rMax: 26, dome: 1.1, id: "i", show: fill })}</g>
      <g opacity="${word}" transform="translate(0 ${(1 - word) * 24})">${txt(540, 870, 120, 900, G, "Stockpot", 'text-anchor="middle" letter-spacing="-4"')}</g>
      <g opacity="${sub}" transform="translate(0 ${(1 - sub) * 18})">${txt(540, 940, 34, 600, MUTE, "How it works", 'text-anchor="middle"')}</g>
    </g>`;
  }

  // 3.4 – 7.6  01 launch a token on a bonding curve
  function launch(t) {
    const a = 3.4, b = 7.6, v = shown(t, a, b);
    if (v <= 0) return "";
    const pop = back(seg(t, a + 0.3, a + 0.9));
    const draw = inOut(seg(t, a + 0.9, a + 2.6));
    // bonding curve: price rises as supply sells
    const X0 = 150, X1 = 930, Y0 = 900, Y1 = 560;
    const curve = (u) => [lerp(X0, X1, u), Y0 - (Y0 - Y1) * (u ** 1.8)];
    let d = "";
    for (let i = 0; i <= 60; i++) { const [x, y] = curve((i / 60) * draw); d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)} `; }
    const [dx, dy] = curve(draw);
    const chips = out3(seg(t, a + 2.4, a + 3.0));
    return `<g opacity="${v}">
      ${header(t, a, b, "01 · LAUNCH", "Launch a token")}
      <g transform="translate(540 400) scale(${pop}) translate(-540 -400)">${coin(540, 400, 92, "$RELAY", 0, 0.92, 0)}</g>
      <path d="M${X0} ${Y0} H${X1}" stroke="${LINE}" stroke-width="3"/>
      <path d="${d}" fill="none" stroke="${G2}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      ${draw > 0 ? `<circle cx="${dx}" cy="${dy}" r="13" fill="${G2}" stroke="#fff" stroke-width="5"/>` : ""}
      <g opacity="${chips}">
        ${(() => {
          const tags = ["Fair bonding curve", "No presale", "Team tokens locked"];
          const widths = tags.map((s) => s.length * 14 + 52), gap = 16;
          let x = 540 - (widths.reduce((a, b) => a + b) + gap * 2) / 2;
          return tags.map((s, i) => {
            const w = widths[i], el = `<rect x="${x}" y="945" width="${w}" height="54" rx="27" fill="#eef6f2"/>${txt(x + w / 2, 981, 25, 700, G, s, 'text-anchor="middle"')}`;
            x += w + gap;
            return el;
          }).join("");
        })()}
      </g>
    </g>`;
  }

  // 7.6 – 11.8  02 pick a basket
  function basket(t) {
    const a = 7.6, b = 11.8, v = shown(t, a, b);
    if (v <= 0) return "";
    const coins = SLOTS.map(([tk], i) => {
      const p = back(seg(t, a + 0.3 + i * 0.18, a + 0.85 + i * 0.18));
      const x = 225 + i * 210, y = 450;
      return `<g transform="translate(${x} ${y}) scale(${p}) translate(${-x} ${-y})">${coin(x, y, 78, tk, [0, 1, 2, 3][i], 0.92, 0)}</g>`;
    }).join("");
    // segmented bar fills left to right, 4px gaps
    const X0 = 96, BW = 888, GAP = 6;
    let x = X0, bars = "";
    SLOTS.forEach(([tk, col, w], i) => {
      const full = (BW - GAP * 3) * (w / 100);
      const grow = inOut(seg(t, a + 1.4 + i * 0.32, a + 1.9 + i * 0.32));
      bars += `<rect x="${x}" y="640" width="${Math.max(0, full * grow)}" height="110" rx="12" fill="${col}"/>`;
      const lab = seg(t, a + 1.8 + i * 0.32, a + 2.1 + i * 0.32);
      bars += `<g opacity="${lab}">${txt(x + 22, 694, 30, 800, i === 1 ? INK : "#fff", tk)}${txt(x + 22, 732, 26, 600, i === 1 ? INK : "#fff", `${w}%`, 'opacity=".85"')}</g>`;
      x += full + GAP;
    });
    const note = out3(seg(t, a + 2.9, a + 3.4));
    return `<g opacity="${v}">
      ${header(t, a, b, "02 · BASKET", "Pick its basket")}
      ${coins}${bars}
      <g opacity="${note}">${txt(540, 850, 34, 600, MUTE, "Up to 5 Stock Tokens or ETH, weighted your way.", 'text-anchor="middle"')}</g>
    </g>`;
  }

  // 11.8 – 16.4  03 trades fill the pot
  function fees(t) {
    const a = 11.8, b = 16.4, v = shown(t, a, b);
    if (v <= 0) return "";
    const trades = [["Buy", "0.42"], ["Buy", "1.10"], ["Sell", "0.25"], ["Buy", "0.80"], ["Buy", "0.36"]];
    let rows = "", drops = "", pot_ = 0;
    trades.forEach(([side, amt], i) => {
      const t0 = a + 0.5 + i * 0.5;
      const p = out3(seg(t, t0, t0 + 0.35));
      const y = 360 + i * 92;
      rows += `<g opacity="${p}" transform="translate(${(1 - p) * -40} 0)">
        <rect x="96" y="${y}" width="380" height="72" rx="16" fill="#f6f4ee"/>
        ${txt(124, y + 46, 28, 800, side === "Buy" ? G2 : "#cc5a2e", side)}
        ${txt(448, y + 46, 28, 700, INK, `${amt} ETH`, 'text-anchor="end"')}
      </g>`;
      // the 1% fee flies to the pot
      const f = seg(t, t0 + 0.3, t0 + 1.0);
      if (f > 0 && f < 1) {
        const [px, py] = arc([476, y + 36], [780, 560], 140, inOut(f));
        drops += `<g opacity="${1 - seg(f, 0.85, 1)}"><circle cx="${px}" cy="${py}" r="26" fill="#d69a12"/>${txt(px, py + 8, 20, 800, INK, "1%", 'text-anchor="middle"')}</g>`;
      }
      if (f >= 1) pot_ += Number(amt) * 0.01;
      else pot_ += Number(amt) * 0.01 * seg(f, 0.85, 1);
    });
    const fill = Math.min(36, (pot_ / 0.0293) * 36);
    const split = out3(seg(t, a + 3.2, a + 3.7));
    return `<g opacity="${v}">
      ${header(t, a, b, "03 · FEES", "Trades fill the pot")}
      ${rows}
      ${pot({ cx: 780, rimY: 590, s: 0.95, seed: 4, heapCount: 36, rMin: 17, rMax: 23, dome: 1.0, id: "f", show: fill })}
      ${txt(780, 820, 40, 900, G, `${pot_.toFixed(4)} ETH`, 'text-anchor="middle"')}
      <g opacity="${split}">
        <rect x="96" y="900" width="888" height="70" rx="35" fill="#eef6f2"/>
        ${txt(540, 945, 28, 700, G, "1% trading fee · half of it goes to holders", 'text-anchor="middle"')}
      </g>
    </g>`;
  }

  // 16.4 – 20.6  04 every hour, the basket is paid out
  function payout(t) {
    const a = 16.4, b = 20.6, v = shown(t, a, b);
    if (v <= 0) return "";
    const secs = Math.max(0, Math.ceil(3 - (t - (a + 0.3)) * 2.2));
    const fire = a + 1.7;
    const holders = [["#1", "0x8f3…a21", "+0.84 NVDA"], ["#2", "0x1c7…9e0", "+0.52 TSLA"], ["#3", "0xa44…07b", "+0.31 SPY"], ["#4", "0x5d2…c18", "+0.0021 ETH"]];
    let rows = "", flying = "";
    holders.forEach(([rank, addr, got], i) => {
      const y = 380 + i * 112;
      const hit = fire + 0.35 + i * 0.28;
      const lit = out3(seg(t, hit + 0.45, hit + 0.75));
      rows += `<g>
        <rect x="520" y="${y}" width="464" height="92" rx="18" fill="${lit > 0.5 ? "#eef6f2" : "#f6f4ee"}"/>
        ${txt(548, y + 57, 28, 800, MUTE, rank)}
        ${txt(612, y + 57, 28, 700, INK, addr)}
        <g opacity="${lit}">${txt(960, y + 57, 28, 800, G2, got, 'text-anchor="end"')}</g>
      </g>`;
      const f = seg(t, hit, hit + 0.55);
      if (f > 0 && f < 1) {
        const [px, py] = arc([270, 520], [600, y + 46], 160, inOut(f));
        flying += coin(px, py, 30, SLOTS[i][0], i, 0.9, 0);
      }
    });
    const clockOn = t < fire ? 1 : 0.35;
    const note = out3(seg(t, a + 2.9, a + 3.4));
    return `<g opacity="${v}">
      ${header(t, a, b, "04 · PAYOUT", "Every hour, holders get paid")}
      ${pot({ cx: 270, rimY: 590, s: 0.95, seed: 4, heapCount: 36, rMin: 17, rMax: 23, dome: 1.0, id: "p", show: lerp(36, 6, seg(t, fire, fire + 1.6)) })}
      <g opacity="${clockOn}">
        <rect x="170" y="760" width="200" height="64" rx="32" fill="${INK}"/>
        ${txt(270, 803, 32, 800, "#fff", `00:0${secs}`, 'text-anchor="middle" font-variant-numeric="tabular-nums"')}
      </g>
      ${rows}${flying}
      <g opacity="${note}">${txt(540, 900, 30, 600, MUTE, "Top 100 holders, ranked by the lowest balance", 'text-anchor="middle"')}${txt(540, 942, 30, 600, MUTE, "they held over the past hour. No sniping.", 'text-anchor="middle"')}</g>
    </g>`;
  }

  // 20.6 – 24  end card
  function outro(t) {
    const a = 20.6, v = out3(seg(t, a, a + 0.5));
    if (v <= 0) return "";
    const fill = out3(seg(t, a + 0.2, a + 1.4)) * 52;
    const l1 = out3(seg(t, a + 0.8, a + 1.3)), l2 = out3(seg(t, a + 1.3, a + 1.8));
    return `<g opacity="${v}">
      ${pot({ cx: 540, rimY: 430, s: 1.3, seed: 9, heapCount: 52, rMin: 18, rMax: 24, dome: 1.15, id: "o", show: fill })}
      <g opacity="${l1}" transform="translate(0 ${(1 - l1) * 20})">
        ${txt(540, 760, 64, 900, INK, "Hold a token.", 'text-anchor="middle" letter-spacing="-1"')}
        ${txt(540, 836, 64, 900, G, "Earn real-world assets.", 'text-anchor="middle" letter-spacing="-1"')}
      </g>
      <g opacity="${l2}">${txt(540, 930, 30, 700, MUTE, "Stockpot · Launching soon on Robinhood Chain", 'text-anchor="middle"')}</g>
    </g>`;
  }

  window.render = (t) => {
    const grid = Array.from({ length: 13 }, (_, i) => `<path d="M${i * 90} 0 V1080M0 ${i * 90} H1080"/>`).join("");
    const ill = t > 11.8 && t < 20.6 ? 1 : 0;
    document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
      <rect width="1080" height="1080" fill="#fff"/>
      <g stroke="${G}" stroke-opacity=".045">${grid}</g>
      ${intro(t)}${launch(t)}${basket(t)}${fees(t)}${payout(t)}${outro(t)}
      ${footnote(ill * 0.8, "Illustrative example")}
    </svg>`;
  };
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stockpot-frames-"));
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: W, height: W }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0"></body></html>`);
  const lib = `const TONES = ${JSON.stringify(art.TONES)}; const TICKERS = ${JSON.stringify(art.TICKERS)};
    ${art.rng.toString()} ${art.coin.toString()} ${art.pot.toString()} (${scene.toString()})();`;
  await page.addScriptTag({ content: lib });
  await page.evaluate(() => document.fonts.load("900 40px 'Inter Display'"));
  const frames = FPS * DURATION;
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.render(t), i / FPS);
    await page.screenshot({ path: path.join(dir, `f${String(i).padStart(4, "0")}.png`) });
  }
  await b.close();
  const outFile = path.join(__dirname, "how-it-works.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "f%04d.png"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow", "-movflags", "+faststart", outFile]);
  // stills for review
  for (const s of [2.6, 6.8, 11, 15.4, 19.2, 23.5]) {
    fs.copyFileSync(path.join(dir, `f${String(Math.round(s * FPS)).padStart(4, "0")}.png`), path.join(process.env.STILLS || dir, `still-${s}.png`));
  }
  if (!process.env.KEEP_FRAMES) fs.rmSync(dir, { recursive: true });
  console.log("wrote", outFile);
})();
