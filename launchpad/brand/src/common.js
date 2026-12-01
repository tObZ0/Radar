// Deterministic starfield so assets are reproducible.
function stars(canvas, w, h, density, seed) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext("2d"); c.scale(dpr, dpr);
  const n = Math.round(w * h * density);
  for (let i = 0; i < n; i++) {
    const big = rnd() < 0.07;
    const r = big ? 1.1 + rnd() * 0.8 : 0.35 + rnd() * 0.7;
    const t = rnd();
    c.globalAlpha = (big ? 0.75 : 0.25) + rnd() * 0.45;
    c.fillStyle = t > 0.86 ? "#C4BBFF" : t < 0.05 ? "#F0B27A" : "#EDE9FF";
    c.beginPath(); c.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2); c.fill();
  }
}
