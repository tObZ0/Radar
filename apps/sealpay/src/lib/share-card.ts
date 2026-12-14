/**
 * Share cards: 1200×630 PNGs drawn in the browser (nothing is uploaded) for posting on
 * X, WhatsApp status and the like. Every number on a card comes from the chain or from
 * what the sender typed; the person sharing sees the card before it goes anywhere.
 */
export type CardSpec =
  | { kind: "caught"; amount: string; asset: string; from?: string; luckiest?: boolean; group?: number }
  | { kind: "sealed"; amount: string; asset: string; from?: string; to?: string; group?: number; opensAt?: number }
  | { kind: "recap"; total: string; asset: string; grabbed: number; shares: number; best?: string; from?: string };

const W = 1200, H = 630;
const C = { night: "#0d0b0a", night2: "#15110f", line: "#2b2420", ink: "#f3ece0", muted: "#b3a99b", faint: "#7d7368", paper: "#efe5d3", paper2: "#e2d5bf", paper3: "#d3c3a8", edge: "#c9b797", wax: "#a12a2a", waxHi: "#d0473f", waxLo: "#5e1517", brass: "#cfa86a" };

function fonts() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string) => (cs.getPropertyValue(n).trim() || fb);
  // next/font puts the real family names in these (the theme's --font-* only point at them).
  return { serif: v("--font-instrument", "Georgia, serif"), sans: v("--font-geist", "system-ui, sans-serif"), mono: v("--font-geist-mono", "ui-monospace, monospace") };
}

function seal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, C.waxHi); g.addColorStop(0.55, C.wax); g.addColorStop(1, C.waxLo);
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const rr = r * (1 + 0.052 * Math.sin(5 * a) + 0.036 * Math.sin(9 * a + 1.3) + 0.024 * Math.sin(14 * a + 2.1));
    const px = x + rr * Math.cos(a), py = y + rr * Math.sin(a);
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "#4a1012"; ctx.lineWidth = r * 0.045;
  ctx.beginPath(); ctx.arc(x, y, r * 0.74, 0, Math.PI * 2); ctx.stroke();
}

function envelope(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, serif: string, letter?: { amount: string; asset: string }) {
  const h = w * 0.62;
  const tri = (pts: number[][], fill: string) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 24;
  ctx.fillStyle = C.paper3; ctx.fillRect(x, y, w, h);
  ctx.restore();
  if (letter) {
    // Opened: flap folded up behind, the letter risen out, the pockets in front of it.
    tri([[x, y], [x + w, y], [x + w / 2, y - h * 0.55]], "#d9ccb2");
    const lx = x + w * 0.07, lw = w * 0.86, ly = y - h * 0.62, lh = h * 1.2;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    ctx.fillStyle = "#f8f2e6"; ctx.fillRect(lx, ly, lw, lh); ctx.restore();
    const size = Math.round(w * 0.12);
    ctx.fillStyle = "#2a211b"; ctx.font = `${size}px ${serif}`;
    ctx.fillText(letter.amount, lx + lw * 0.08, ly + size * 1.35);
    const aw = ctx.measureText(letter.amount + " ").width;
    ctx.fillStyle = C.wax; ctx.font = `italic ${size}px ${serif}`;
    ctx.fillText(letter.asset, lx + lw * 0.08 + aw, ly + size * 1.35);
  }
  tri([[x, y], [x + w * 0.49, y + h * 0.56], [x, y + h]], "#e6dac4");
  tri([[x + w, y], [x + w * 0.51, y + h * 0.56], [x + w, y + h]], "#e6dac4");
  tri([[x, y + h], [x + w / 2, y + h * 0.48], [x + w, y + h]], C.paper);
  ctx.strokeStyle = C.edge; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + w / 2, y + h * 0.48); ctx.lineTo(x + w, y + h); ctx.stroke();
  if (!letter) {
    tri([[x, y], [x + w, y], [x + w / 2, y + h * 0.6]], "#eadfca");
    ctx.strokeStyle = "#bba985"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y + h * 0.6); ctx.lineTo(x + w, y); ctx.stroke();
    seal(ctx, x + w / 2, y + h * 0.6, w * 0.1);
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

const fmtDate = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function cardCopy(s: CardSpec): { eyebrow: string; title: string; sub?: string; badge?: string } {
  switch (s.kind) {
    case "caught":
      return {
        eyebrow: s.group ? `From ${s.from ? `${s.from}'s` : "a"} group envelope` : `From ${s.from || "a friend"}`,
        title: `I caught ${s.amount} ${s.asset}`,
        sub: s.group ? `One of ${s.group} shares. Tapped the seal, money landed.` : "Tapped the seal, money landed.",
        badge: s.luckiest ? "Luckiest so far" : undefined,
      };
    case "sealed":
      return {
        eyebrow: s.opensAt ? `Opens ${fmtDate(s.opensAt)}` : "Sealed",
        title: s.group ? `${s.amount} ${s.asset} for the first ${s.group} to open it` : `${s.amount} ${s.asset}, sealed${s.to ? ` for ${s.to}` : ""}`,
        sub: s.opensAt ? "Locked until then. Nobody can open it early." : "Tap the seal. It's yours.",
      };
    case "recap":
      return {
        eyebrow: `${s.from ? `${s.from}'s` : "A"} group envelope`,
        title: `${s.grabbed} ${s.grabbed === 1 ? "person" : "people"} grabbed ${s.total} ${s.asset}`,
        sub: s.best ? `Luckiest share: ${s.best} ${s.asset}.${s.grabbed < s.shares ? ` ${s.shares - s.grabbed} still inside.` : ""}` : undefined,
      };
  }
}

export async function renderCard(spec: CardSpec, site = typeof location !== "undefined" ? location.host : "sealpay"): Promise<Blob> {
  await document.fonts.ready;
  const f = fonts();
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.night; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.72, H * 0.2, 10, W * 0.72, H * 0.2, W * 0.7);
  glow.addColorStop(0, "rgba(207,168,106,.16)"); glow.addColorStop(1, "rgba(207,168,106,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  const copy = cardCopy(spec);
  const opened = spec.kind === "caught";
  envelope(ctx, 700, opened ? 262 : 200, 420, f.serif, opened ? { amount: spec.amount, asset: spec.asset } : undefined);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.brass; ctx.font = `500 22px ${f.mono}`;
  ctx.fillText(copy.eyebrow.toUpperCase().split("").join(String.fromCharCode(8202)), 72, 150);
  ctx.fillStyle = C.ink; ctx.font = `64px ${f.serif}`;
  const lines = wrap(ctx, copy.title, 560).slice(0, 4);
  lines.forEach((l, i) => ctx.fillText(l, 72, 232 + i * 72));
  let y = 232 + lines.length * 72 + 8;
  if (copy.sub) {
    ctx.fillStyle = C.muted; ctx.font = `26px ${f.sans}`;
    wrap(ctx, copy.sub, 540).slice(0, 2).forEach((l, i) => ctx.fillText(l, 72, y + i * 36));
    y += 80;
  }
  if (copy.badge) {
    ctx.font = `600 18px ${f.mono}`;
    const t = copy.badge.toUpperCase();
    const bw = ctx.measureText(t).width + 40;
    ctx.fillStyle = C.wax; ctx.beginPath(); ctx.roundRect(72, y - 6, bw, 40, 20); ctx.fill();
    ctx.fillStyle = C.paper; ctx.fillText(t, 92, y + 21);
  }
  // Footer: the brand, small.
  seal(ctx, 90, H - 66, 16);
  ctx.fillStyle = C.ink; ctx.font = `30px ${f.serif}`; ctx.fillText("Sealpay", 120, H - 56);
  ctx.fillStyle = C.faint; ctx.font = `18px ${f.mono}`;
  const host = site.replace(/^www\./, "");
  ctx.fillText(host, W - 72 - ctx.measureText(host).width, H - 58);

  return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't draw the card."))), "image/png"));
}
