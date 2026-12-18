// Turn a 64-hex block hash into a calligraphic glyph: a pen path drawn with a broad nib.
// Deterministic: the same hash always writes the same glyph.
function glyphFromHash(hash, opts = {}) {
  const W = opts.w ?? 200, H = opts.h ?? 200, nibW = opts.nib ?? 15, nibAngle = (opts.angle ?? 38) * Math.PI / 180;
  const bytes = [];
  for (let i = 0; i < 64; i += 2) bytes.push(parseInt(hash.slice(i, i + 2), 16));
  // Skip the leading zero bytes (proof of work) — use the "written" part of the hash.
  let k = 0; while (k < bytes.length - 12 && bytes[k] === 0) k++;
  const b = bytes.slice(k).concat(bytes.slice(0, k));
  // Control points: a short cursive word written left to right on a baseline, with cursive loops.
  const n = 5, pts = [];
  const mx = W * 0.14, base = H * 0.78, top = H * 0.2;
  pts.push([mx * 0.6, base]); // the pen lands on the line
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n;
    const x = mx + t * (W - 2 * mx) + ((b[i * 3] / 255) - 0.5) * W * 0.08;
    const y = top + (b[i * 3 + 1] / 255) * (base - top);
    const loop = b[i * 3 + 2];
    if (loop > 165 && i < n - 1) {
      // A cursive loop rising from (x, y): up the right side, over the top, back down the left.
      const r = W * (0.045 + ((loop - 165) / 90) * 0.04), hgt = r * (2.2 + (loop % 7) / 4);
      pts.push([x, y], [x + r, y - hgt * 0.65], [x, y - hgt], [x - r * 0.9, y - hgt * 0.6], [x + r * 0.15, y]);
    } else pts.push([x, y]);
  }
  pts.push([W - mx * 0.6, base - H * 0.08]); // the pen lifts away
  // Catmull-Rom spline through the points, densely sampled.
  const P = [pts[0], ...pts, pts[pts.length - 1]], samples = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let s = 0; s < 40; s++) {
      const t = s / 40, t2 = t * t, t3 = t2 * t;
      samples.push([0, 1].map(d => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  samples.push(pts[pts.length - 1]);
  // Broad nib: sweep a slanted line segment along the path. Pressure tapers at both ends.
  const quads = [], N = samples.length;
  const ex = Math.cos(nibAngle), ey = -Math.sin(nibAngle);
  for (let i = 0; i < N - 1; i++) {
    const press = (j) => { const t = j / (N - 1); return 0.25 + 0.75 * Math.min(1, t / 0.08) * Math.min(1, (1 - t) / 0.12); };
    const a = samples[i], c = samples[i + 1], wa = nibW * press(i) / 2, wc = nibW * press(i + 1) / 2;
    quads.push([[a[0] - ex * wa, a[1] - ey * wa], [a[0] + ex * wa, a[1] + ey * wa], [c[0] + ex * wc, c[1] + ey * wc], [c[0] - ex * wc, c[1] - ey * wc]]);
  }
  const d = quads.map(q => "M" + q.map(p => p[0].toFixed(2) + "," + p[1].toFixed(2)).join("L") + "Z").join("");
  const end = samples[N - 1], start = samples[0];
  return { d, start, end, pts };
}
if (typeof module !== "undefined") module.exports = { glyphFromHash };
