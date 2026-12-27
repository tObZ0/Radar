"use client";
import { useEffect, useRef } from "react";

const LEVELS = 7, RADIUS = 0.62, SPINE = 120;
type RGB = [number, number, number];
const FAR: RGB = [92, 84, 255], NEAR: RGB = [245, 244, 255], LIT: RGB = [216, 255, 62], HURT: RGB = [255, 132, 104], HURT_FAR: RGB = [140, 74, 214];
const mix = (a: RGB, b: RGB, k: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;

/** One dot for every byte of a real signature, tied into a trefoil knot. It comes apart when `tied` is false. */
export function Knot({ signature, tied, className }: { signature: string; tied: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const goal = useRef(0);
  const redraw = useRef<() => void>(() => {});
  useEffect(() => { goal.current = tied ? 0 : 1; redraw.current(); }, [tied]);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!;
    const n = (signature.length - 2) / 2;
    const at = (t: number) => [Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t) * 1.15];
    const spine = Array.from({ length: SPINE }, (_, i) => at((i / SPINE) * Math.PI * 2)), sp = new Float32Array(SPINE * 3);
    const home = new Float32Array(n * 3), away = new Float32Array(n * 3), size = new Float32Array(n), lit = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const byte = parseInt(signature.slice(2 + i * 2, 4 + i * 2), 16), t = (i / n) * Math.PI * 2, p = at(t), q = at(t + 0.001);
      const T = q.map((v, k) => v - p[k]), tl = Math.hypot(...T);
      // Two directions at right angles to the strand, so dots can wrap around it.
      const N = [T[1], -T[0], 0], nl = Math.hypot(N[0], N[1]) || 1; N[0] /= nl; N[1] /= nl;
      const B = [-T[2] * N[1] / tl, T[2] * N[0] / tl, (T[0] * N[1] - T[1] * N[0]) / tl];
      const a = i * 2.399963, r = RADIUS;
      const h = Math.sin(i * 127.1) * 43758.5453, rnd = h - Math.floor(h);
      for (let k = 0; k < 3; k++) {
        const out = N[k] * Math.cos(a) + B[k] * Math.sin(a);
        home[i * 3 + k] = p[k] + out * r;
        away[i * 3 + k] = p[k] * (0.5 + rnd) + out * (0.8 + rnd * rnd * 3.4);
      }
      size[i] = 1 + (byte / 255) * 1.5; lit[i] = byte > 222 ? 1 : 0;
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, frame = 0, seen = true, loose = goal.current, px = 0, py = 0, mx = 0, my = 0;
    const draw = (time: number) => {
      const wide = W > 900, scale = wide ? Math.min(H * 0.098, W * 0.066) : Math.min(H, W) * 0.118;
      const cx = wide ? W * 0.715 : W / 2, cy = H * (wide ? 0.41 : 0.5);
      loose = still ? goal.current : loose + (goal.current - loose) * 0.055;
      px += (mx - px) * 0.05; py += (my - py) * 0.05;
      const swing = still ? 0.6 : time * 0.0004, ry = Math.sin(swing) * 0.55 + px * 0.8, rx = -0.25 + Math.cos(swing * 0.8) * 0.3 + py * 0.6, rz = still ? 0.3 : time * 0.00012;
      const sy = Math.sin(ry), cY = Math.cos(ry), sx = Math.sin(rx), cX = Math.cos(rx), sz = Math.sin(rz), cz = Math.cos(rz);
      const view = (x: number, y: number, z: number) => { const x0 = x * cz - y * sz, y0 = x * sz + y * cz, x1 = x0 * cY + z * sy, z1 = z * cY - x0 * sy, y1 = y0 * cX - z1 * sx, z2 = z1 * cX + y0 * sx, d = Math.min(1.7, 14 / Math.max(1, 14 - z2)); return [cx + x1 * scale * d, cy + y1 * scale * d, z2, d]; };
      spine.forEach((p, i) => sp.set(view(p[0], p[1], p[2]).slice(0, 3), i * 3));
      const solid = loose < 0.12, reach = (RADIUS * scale * 1.02) ** 2;
      const plain = Array.from({ length: LEVELS }, () => new Path2D()), bright = Array.from({ length: LEVELS }, () => new Path2D());
      for (let i = 0; i < n; i++) {
        const j = i * 3, x = home[j] + (away[j] - home[j]) * loose, y = home[j + 1] + (away[j + 1] - home[j + 1]) * loose, z = home[j + 2] + (away[j + 2] - home[j + 2]) * loose;
        const [X, Y, z2, d] = view(x, y, z), r = size[i] * d * d * (scale / 62);
        // While tied, the strand hides its own far side and anything passing behind it.
        if (solid) { let hidden = false; for (let k = 0; k < SPINE * 3 && !hidden; k += 3) { const depth = sp[k + 2] - z2; if (depth > 0.12) { const dx = sp[k] - X, dy = sp[k + 1] - Y; hidden = dx * dx + dy * dy < reach; } } if (hidden) continue; }
        const level = Math.max(0, Math.min(LEVELS - 1, Math.floor(((z2 + 1.9) / 3.8) * LEVELS)));
        const path = (lit[i] ? bright : plain)[level]; path.moveTo(X + r, Y); path.arc(X, Y, r, 0, 7);
      }
      g.clearRect(0, 0, W, H);
      const hurt = Math.min(1, loose * 1.4);
      for (let l = 0; l < LEVELS; l++) {
        const k = l / (LEVELS - 1), far: RGB = [0, 1, 2].map((i) => FAR[i] + (HURT_FAR[i] - FAR[i]) * hurt) as RGB, near: RGB = [0, 1, 2].map((i) => NEAR[i] + (HURT[i] - NEAR[i]) * hurt) as RGB;
        g.fillStyle = mix(far, near, k); g.fill(plain[l]);
        g.fillStyle = mix(far, hurt > 0.5 ? near : LIT, k); g.fill(bright[l]);
      }
    };
    const loop = (t: number) => { frame = 0; draw(t); if (seen && !still) frame = requestAnimationFrame(loop); };
    const kick = () => { if (!frame) frame = requestAnimationFrame(loop); };
    redraw.current = kick;
    const fit = new ResizeObserver(() => { const k = Math.min(devicePixelRatio, 2); W = c.clientWidth; H = c.clientHeight; c.width = W * k; c.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); kick(); });
    fit.observe(c);
    const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) kick(); }); view.observe(c);
    const move = (e: PointerEvent) => { if (e.pointerType === "mouse") { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; } };
    addEventListener("pointermove", move, { passive: true });
    return () => { cancelAnimationFrame(frame); fit.disconnect(); view.disconnect(); removeEventListener("pointermove", move); redraw.current = () => {}; };
  }, [signature]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className ?? ""}`} />;
}
