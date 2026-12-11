// Qseal motion piece. Pure function of time: draw(ctx, t) renders the frame at t seconds.
// Loaded into a page by brand/video/render.mjs, which steps t at a fixed frame rate.
(function () {
  const W = 1920, H = 1080, CX = W / 2, CY = H / 2;
  const INK = "#07090c", BTC = "#F7931A", AMB = "#FFB347", Q = "#3BE3F0", TEXT = "#eef2f5", MUTED = "#8a96a3";
  const DURATION = 23;
  const SANS = "Inter Display, Inter, sans-serif", MONO = "JetBrains Mono, monospace";

  // ---------- helpers ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const easeOut = (k) => 1 - Math.pow(1 - k, 3);
  const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const easeBack = (k) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const fadeWindow = (t, a, b, f = 0.4) => Math.min(seg(t, a, a + f), 1 - seg(t, b - f, b));
  function hash(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  const HEX = "0123456789abcdef";
  const mix = (k) => {
    const a = [0xf7, 0x93, 0x1a], b = [0x3b, 0xe3, 0xf0];
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;
  };
  // 67 chain digits (fixed, so every render is identical)
  const DIGITS = Array.from({ length: 67 }, (_, i) => Math.floor(hash(i + 3) * 16));
  const FP = "QS1-7F3A-9C21-E08B-44D2";
  const MEMO = "qseal:v1:fp=be7083753003f306…bd4ee0d52:digest=02f11cc5b1ba51ad…3654cbaf0:pair=WBTC";

  /** Text that resolves left to right out of random hex characters. */
  function scramble(str, k, t) {
    const n = str.length, done = Math.floor(k * n * 1.15 - n * 0.15);
    let out = "";
    for (let i = 0; i < n; i++) {
      const c = str[i];
      if (i < done || c === " ") out += c;
      else if (i < done + 10 && k > 0) out += HEX[Math.floor(hash(i * 13 + Math.floor(t * 30)) * 16)];
      else out += " ";
    }
    return out;
  }

  // ---------- seal mark (32-unit grid, same geometry as the site's SealMark) ----------
  const TEETH = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 13.6 : 15.6;
    return [16 + r * Math.cos(a), 16 + r * Math.sin(a)];
  });
  const BOWL = new Path2D("M17.15 20.92A6.3 6.3 0 1 1 20.92 17.15");
  function drawMark(ctx, cx, cy, radius, alpha = 1, rot = 0) {
    const s = radius / 15.6;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.translate(-16, -16);
    const g = ctx.createLinearGradient(0, 0, 32, 32);
    g.addColorStop(0, BTC); g.addColorStop(0.6, AMB); g.addColorStop(1, Q);
    ctx.beginPath();
    TEETH.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath(); ctx.arc(16, 16, 12.3, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(7,9,12,.35)"; ctx.lineWidth = 0.22; ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 3.6; ctx.lineCap = "round"; ctx.stroke(BOWL);
    ctx.save(); ctx.translate(21.5, 21.5); ctx.rotate(Math.PI / 4);
    roundRect(ctx, -2.7, -2.7, 5.4, 5.4, 1.1); ctx.fillStyle = INK; ctx.fill();
    roundRect(ctx, -1.5, -1.5, 3, 3, 0.55); ctx.fillStyle = Q; ctx.fill();
    ctx.restore();
    ctx.restore();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------- background ----------
  function background(ctx, t) {
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, W, H);
    // drifting glows
    const gx = CX + Math.cos(t * 0.25) * 380, gy = CY + Math.sin(t * 0.31) * 160;
    let g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 900);
    g.addColorStop(0, "rgba(247,147,26,.10)"); g.addColorStop(1, "rgba(247,147,26,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const qx = W - 200 + Math.sin(t * 0.2) * 200, qy = H - 100;
    g = ctx.createRadialGradient(qx, qy, 0, qx, qy, 900);
    g.addColorStop(0, "rgba(59,227,240,.07)"); g.addColorStop(1, "rgba(59,227,240,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // hash field: faint hex glyphs that tick over, brighter where a slow scan line passes
    ctx.font = `500 15px ${MONO}`;
    ctx.textBaseline = "middle";
    const scan = ((t * 140) % (H + 400)) - 200;
    for (let r = 0; r < 36; r++) {
      const y = 16 + r * 30;
      const near = Math.max(0, 1 - Math.abs(y - scan) / 160);
      for (let c = 0; c < 88; c++) {
        const x = 12 + c * 22;
        const h = hash(c * 97 + r * 131);
        if (h < 0.42) continue;
        const ch = HEX[Math.floor(hash(c * 7 + r * 19 + Math.floor(t * (2 + h * 6))) * 16)];
        const a = 0.028 + 0.05 * near * h;
        ctx.fillStyle = near > 0.3 && h > 0.9 ? `rgba(59,227,240,${a * 2.2})` : `rgba(255,255,255,${a})`;
        ctx.fillText(ch, x, y);
      }
    }
    // vignette
    g = ctx.createRadialGradient(CX, CY, 300, CX, CY, 1150);
    g.addColorStop(0, "rgba(7,9,12,0)"); g.addColorStop(1, "rgba(7,9,12,.85)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // ---------- text helpers ----------
  function text(ctx, str, x, y, { font, color = TEXT, align = "center", alpha = 1, spacing = 0, gradient = null }) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${spacing}px`;
    if (gradient) {
      const w = ctx.measureText(str).width;
      const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
      const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
      gradient.forEach(([o, c]) => g.addColorStop(o, c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  const off = document.createElement("canvas");
  off.width = W; off.height = H;
  const octx = off.getContext("2d");
  /** Draw `paint` through slice displacement + chroma offset. */
  function glitch(ctx, paint, amount, t, y0, y1) {
    octx.clearRect(0, 0, W, H);
    paint(octx);
    if (amount <= 0.001) { ctx.drawImage(off, 0, 0); return; }
    const frame = Math.floor(t * 30);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.35 * amount;
    ctx.filter = "hue-rotate(160deg)";
    ctx.drawImage(off, -10 * amount, 0);
    ctx.filter = "none";
    ctx.restore();
    let y = y0;
    let i = 0;
    while (y < y1) {
      const h = 6 + Math.floor(hash(frame * 31 + i) * 34);
      const dx = (hash(frame * 17 + i * 3) - 0.5) * 140 * amount * (hash(i + frame) > 0.55 ? 1 : 0.1);
      ctx.drawImage(off, 0, y, W, h, dx, y, W, h);
      y += h; i++;
    }
    ctx.drawImage(off, 0, 0, W, y0, 0, 0, W, y0);
    ctx.drawImage(off, 0, y1, W, H - y1, 0, y1, W, H - y1);
  }

  // ---------- chain geometry (bars → ring morph) ----------
  const R0 = 262, RMAX = 82;
  function chainSegments(t, morph, ringRot) {
    const segs = [];
    const span = 1320, x0 = CX - span / 2, step = span / 66, base = CY + 170;
    for (let i = 0; i < 67; i++) {
      const grow = easeOut(seg(t, 5.2 + i * 0.022, 5.9 + i * 0.022));
      const lenL = (40 + DIGITS[i] * 17) * grow;
      const lenR = RMAX * (0.28 + (0.72 * DIGITS[i]) / 15) * grow;
      const a = -Math.PI / 2 + ((i - 33) / 67) * Math.PI * 2 + ringRot;
      // small stagger so the sweep reads left to right, but bases never cross
      const k = easeInOut(clamp(morph * 1.15 - (Math.abs(i - 33) / 33) * 0.15));
      // base glides from the baseline to the ring; bar shrinks mid-flight, then regrows radially
      const bx = lerp(x0 + i * step, CX + R0 * Math.cos(a), k);
      const by = lerp(base, CY + R0 * Math.sin(a), k);
      let dir = -Math.PI / 2, target = a;
      while (target - dir > Math.PI) target -= Math.PI * 2;
      while (target - dir < -Math.PI) target += Math.PI * 2;
      const ang = lerp(dir, target, k);
      const len = lerp(lenL, lenR, k) * (1 - 0.85 * Math.sin(Math.PI * k));
      segs.push({
        x1: bx, y1: by, x2: bx + len * Math.cos(ang), y2: by + len * Math.sin(ang),
        color: mix(i / 66),
        width: lerp(9, 7.5, k), grow, i,
      });
    }
    return segs;
  }

  // ---------- scenes ----------
  function sceneThreat(ctx, t) {
    if (t > 4.6) return;
    const a1 = fadeWindow(t, 0.3, 4.5, 0.5);
    text(ctx, scramble("Bitcoin is secured by elliptic-curve signatures.", easeOut(seg(t, 0.3, 1.6)), t), CX, CY - 40,
      { font: `600 64px ${SANS}`, alpha: a1, spacing: -1.2 });
    const k2 = seg(t, 1.9, 3.0);
    const gl = Math.max(0, Math.sin(seg(t, 3.0, 4.2) * Math.PI)) * (0.6 + 0.4 * hash(Math.floor(t * 30)));
    glitch(ctx, (c) => {
      text(c, scramble("A large enough quantum computer can forge them.", easeOut(k2), t), CX, CY + 60,
        { font: `600 64px ${SANS}`, alpha: a1 * (k2 > 0 ? 1 : 0), spacing: -1.2, gradient: [[0, BTC], [1, AMB]] });
    }, gl, t, CY + 5, CY + 80);
    text(ctx, "Q-DAY", CX, CY - 150, { font: `500 20px ${MONO}`, color: Q, alpha: a1 * 0.9, spacing: 8 });
  }

  function sceneChains(ctx, t) {
    if (t < 4.6 || t > 14.2) return;
    const headA = fadeWindow(t, 4.7, 8.6, 0.5);
    text(ctx, "Hash functions are not.", CX, CY - 250, { font: `600 72px ${SANS}`, alpha: headA * easeOut(seg(t, 4.7, 5.3)), spacing: -1.5 });
    text(ctx, "Qseal signs with SHA-256 hash chains. 67 chains · w = 16 · one-time keys.", CX, CY - 190,
      { font: `400 26px ${SANS}`, color: MUTED, alpha: headA * seg(t, 5.0, 5.6) });

    const morph = seg(t, 7.8, 9.2);
    const ringRot = (t - 7.8) * 0.06;
    const fadeOutAll = 1 - seg(t, 13.6, 14.1);
    const segs = chainSegments(t, morph, Math.max(0, ringRot));
    ctx.save();
    ctx.lineCap = "round";
    for (const s of segs) {
      if (s.grow <= 0) continue;
      ctx.globalAlpha = fadeOutAll;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      // bead: one hash iteration travelling up the chain
      if (morph < 0.05) {
        const bk = (t * 0.9 + s.i * 0.137) % 1;
        const bx = lerp(s.x1, s.x2, bk), by = lerp(s.y1, s.y2, bk);
        ctx.fillStyle = "rgba(255,255,255,.85)";
        ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    // baseline label under the bars
    text(ctx, "H(H(H(…H(sk)…)))", CX, CY + 230, { font: `500 22px ${MONO}`, color: MUTED, alpha: fadeWindow(t, 5.6, 8.0, 0.4), spacing: 2 });

    if (t < 8.9) return;
    // the seal
    const stamp = seg(t, 9.0, 9.55);
    const sc = lerp(1.7, 1, easeBack(stamp));
    ctx.save();
    ctx.globalAlpha = fadeOutAll;
    // ripple
    for (let j = 0; j < 2; j++) {
      const rk = seg(t, 9.45 + j * 0.18, 10.6 + j * 0.18);
      if (rk > 0 && rk < 1) {
        ctx.strokeStyle = `rgba(59,227,240,${0.5 * (1 - rk)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(CX, CY, lerp(230, 520, easeOut(rk)), 0, Math.PI * 2); ctx.stroke();
      }
    }
    // dashed inner ring
    ctx.setLineDash([3, 12]);
    ctx.strokeStyle = `rgba(59,227,240,${0.35 * seg(t, 9.3, 9.8)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(CX, CY, 248, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // glow
    const gl = ctx.createRadialGradient(CX, CY, 100, CX, CY, 420);
    gl.addColorStop(0, `rgba(247,147,26,${0.25 * stamp})`); gl.addColorStop(1, "rgba(247,147,26,0)");
    ctx.fillStyle = gl; ctx.fillRect(CX - 450, CY - 450, 900, 900);
    ctx.restore();
    drawMark(ctx, CX, CY, 205 * sc, easeOut(stamp) * fadeOutAll, (1 - easeOut(stamp)) * -0.5);

    // fingerprint
    const fa = fadeWindow(t, 10.1, 14.0, 0.4);
    text(ctx, "SEALED", CX - 860, CY - 30, { font: `500 18px ${MONO}`, color: Q, alpha: fa, align: "left", spacing: 6 });
    text(ctx, scramble(FP, easeOut(seg(t, 10.2, 11.4)), t), CX - 860, CY + 20, { font: `600 30px ${MONO}`, alpha: fa, align: "left", spacing: 0.5 });
    text(ctx, "fingerprint", CX - 860, CY + 62, { font: `400 22px ${SANS}`, color: MUTED, alpha: fa * seg(t, 11.0, 11.5), align: "left" });
    text(ctx, "WBTC", CX + 860, CY - 30, { font: `500 18px ${MONO}`, color: BTC, alpha: fadeWindow(t, 10.6, 14.0, 0.4), align: "right", spacing: 6 });
    text(ctx, "paired + recorded", CX + 860, CY + 20, { font: `600 32px ${SANS}`, alpha: fadeWindow(t, 10.7, 14.0, 0.4), align: "right", spacing: -0.5 });
    text(ctx, "in the seal and memo", CX + 860, CY + 62, { font: `400 22px ${SANS}`, color: MUTED, alpha: fadeWindow(t, 11.1, 14.0, 0.4), align: "right" });
  }

  function sceneSteps(ctx, t) {
    if (t < 14 || t > 19.3) return;
    const all = 1 - seg(t, 18.7, 19.2);
    text(ctx, "Launch. Pair. Seal.", CX, 330, { font: `600 64px ${SANS}`, alpha: all * easeOut(seg(t, 14.0, 14.5)), spacing: -1.4 });
    const steps = [
      ["01", "Create", "Launch your coin on Pump.fun."],
      ["02", "Pair", "Paired with WBTC in the seal."],
      ["03", "Seal", "Fingerprint written on-chain."],
    ];
    const cw = 470, gap = 60, x0 = CX - (cw * 3 + gap * 2) / 2, y = 440, ch = 250;
    // connector line
    const lk = easeInOut(seg(t, 14.6, 16.0));
    ctx.save();
    ctx.globalAlpha = all;
    const lg = ctx.createLinearGradient(x0, 0, x0 + cw * 3 + gap * 2, 0);
    lg.addColorStop(0, BTC); lg.addColorStop(1, Q);
    ctx.strokeStyle = lg; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, y + ch + 50); ctx.lineTo(x0 + (cw * 3 + gap * 2) * lk, y + ch + 50); ctx.stroke();
    ctx.restore();
    steps.forEach(([n, title, desc], i) => {
      const k = easeOut(seg(t, 14.3 + i * 0.35, 15.0 + i * 0.35));
      const x = x0 + i * (cw + gap), yy = y + (1 - k) * 60;
      ctx.save();
      ctx.globalAlpha = all * k;
      roundRect(ctx, x, yy, cw, ch, 22);
      ctx.fillStyle = "rgba(15,19,24,.92)"; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.09)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
      text(ctx, n, x + 40, yy + 70, { font: `500 22px ${MONO}`, color: i === 2 ? Q : BTC, alpha: all * k, align: "left", spacing: 3 });
      text(ctx, title, x + 40, yy + 145, { font: `600 52px ${SANS}`, alpha: all * k, align: "left", spacing: -1 });
      text(ctx, desc, x + 40, yy + 200, { font: `400 26px ${SANS}`, color: MUTED, alpha: all * k, align: "left" });
      // node on connector
      ctx.save(); ctx.globalAlpha = all * clamp(lk * 3 - i); ctx.fillStyle = i === 2 ? Q : BTC;
      ctx.beginPath(); ctx.arc(x + 40, y + ch + 50, 7, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
    // memo typing
    const mk = seg(t, 16.3, 18.2);
    const shown = MEMO.slice(0, Math.floor(MEMO.length * mk));
    const caret = Math.floor(t * 3) % 2 ? "▍" : " ";
    text(ctx, "MEMO", x0, y + ch + 140, { font: `500 18px ${MONO}`, color: MUTED, alpha: all * seg(t, 16.1, 16.4), align: "left", spacing: 5 });
    text(ctx, shown + (mk > 0 ? caret : ""), x0 + 100, y + ch + 140, { font: `500 24px ${MONO}`, color: Q, alpha: all, align: "left" });
  }

  function sceneEnd(ctx, t) {
    if (t < 19.0) return;
    const k = seg(t, 19.1, 19.8);
    const my = CY - 120;
    // tick ring drawing on
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 67; i++) {
      const ik = easeOut(seg(t, 19.2 + i * 0.012, 19.8 + i * 0.012));
      if (ik <= 0) continue;
      const a = (i / 67) * Math.PI * 2 - Math.PI / 2 + (t - 19) * 0.05;
      const r0 = 178, len = 46 * (0.28 + (0.72 * DIGITS[i]) / 15) * ik;
      ctx.strokeStyle = mix(1 - Math.abs(1 - (2 * i) / 67));
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(CX + r0 * Math.cos(a), my + r0 * Math.sin(a));
      ctx.lineTo(CX + (r0 + len) * Math.cos(a), my + (r0 + len) * Math.sin(a));
      ctx.stroke();
    }
    ctx.restore();
    const gl = ctx.createRadialGradient(CX, my, 40, CX, my, 320);
    gl.addColorStop(0, `rgba(247,147,26,${0.22 * k})`); gl.addColorStop(1, "rgba(247,147,26,0)");
    ctx.fillStyle = gl; ctx.fillRect(CX - 340, my - 340, 680, 680);
    drawMark(ctx, CX, my, 150 * lerp(0.6, 1, easeBack(k)), easeOut(k));

    const tk = easeOut(seg(t, 19.9, 20.6));
    text(ctx, "Qseal", CX, my + 330 - (1 - tk) * 20, { font: `600 96px ${SANS}`, alpha: tk, spacing: -2.5 });
    const gk = easeOut(seg(t, 20.4, 21.1));
    text(ctx, "Seal your coin for Bitcoin's quantum future.", CX, my + 400 - (1 - gk) * 14,
      { font: `500 38px ${SANS}`, alpha: gk, spacing: -0.6, gradient: [[0, BTC], [0.55, AMB], [1, Q]] });
    const ck = seg(t, 21.0, 21.6);
    text(ctx, "qseal.fun   ·   @qseal_btc   ·   $QSEAL", CX, my + 480, { font: `500 26px ${MONO}`, color: "#c7cfd6", alpha: ck, spacing: 2 });
  }

  function draw(ctx, t) {
    ctx.save();
    background(ctx, t);
    sceneThreat(ctx, t);
    sceneChains(ctx, t);
    sceneSteps(ctx, t);
    sceneEnd(ctx, t);
    // global fade in/out
    const fade = Math.max(1 - seg(t, 0, 0.4), seg(t, DURATION - 0.5, DURATION));
    if (fade > 0) { ctx.fillStyle = `rgba(7,9,12,${fade})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }

  window.QSEAL_VIDEO = { W, H, DURATION, draw };
})();
