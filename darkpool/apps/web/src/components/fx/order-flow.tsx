"use client";
import { useEffect, useRef } from "react";

/**
 * Hero background: sealed orders (particles) drift into a central pool from both sides.
 * Every BATCH_MS the pool "clears": a ring pulse expands and settled trades rise out of it.
 * Bids are violet, asks are pale. Pure canvas, no dependencies; paused when hidden or reduced-motion.
 */
const BATCH_MS = 1000;

interface P { x: number; y: number; vx: number; vy: number; bid: boolean; life: number; size: number; trail: { x: number; y: number }[] }
interface Ring { r: number; a: number }
interface Rise { x: number; y: number; a: number; vy: number }

export function OrderFlow({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, raf = 0, last = performance.now(), lastBatch = last, running = true;
    const ps: P[] = [], rings: Ring[] = [], rises: Rise[] = [];
    let absorbed = 0;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const pool = () => ({ x: w * (w < 700 ? 0.5 : 0.72), y: h * 0.46, r: Math.min(w, h) * (w < 700 ? 0.16 : 0.13) });

    const spawn = () => {
      const bid = Math.random() < 0.5;
      const y = h * (0.1 + Math.random() * 0.8);
      ps.push({ x: bid ? -10 : w + 10, y, vx: 0, vy: 0, bid, life: 0, size: 1 + Math.random() * 1.6, trail: [] });
    };

    const frame = (t: number) => {
      if (!running) return;
      const dt = Math.min(50, t - last) / 16.67;
      last = t;
      ctx.clearRect(0, 0, w, h);
      const P = pool();

      // pool glow
      const g = ctx.createRadialGradient(P.x, P.y, 0, P.x, P.y, P.r * 2.4);
      g.addColorStop(0, "rgba(143,124,242,0.28)");
      g.addColorStop(0.5, "rgba(143,124,242,0.09)");
      g.addColorStop(1, "rgba(143,124,242,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(P.x, P.y, P.r * 2.4, 0, Math.PI * 2); ctx.fill();
      // pool core: a dark disc with a faint rim
      ctx.fillStyle = "#07070a";
      ctx.beginPath(); ctx.arc(P.x, P.y, P.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(164,147,255,0.35)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(P.x, P.y, P.r, 0, Math.PI * 2); ctx.stroke();
      // rotating dashed orbit (sealed book)
      ctx.save(); ctx.translate(P.x, P.y); ctx.rotate(t / 9000);
      ctx.setLineDash([2, 7]); ctx.strokeStyle = "rgba(236,236,241,0.18)";
      ctx.beginPath(); ctx.arc(0, 0, P.r * 1.35, 0, Math.PI * 2); ctx.stroke();
      ctx.restore(); ctx.setLineDash([]);

      if (Math.random() < 0.7 * dt && ps.length < 160) spawn();

      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]!;
        const dx = P.x - p.x, dy = P.y - p.y, d = Math.hypot(dx, dy) || 1;
        const pull = 0.035 + 18 / (d + 60);
        p.vx = (p.vx + (dx / d) * pull * dt) * 0.965;
        p.vy = (p.vy + (dy / d) * pull * dt + Math.sin((t + i * 97) / 700) * 0.01) * 0.965;
        p.x += p.vx * dt * 1.6; p.y += p.vy * dt * 1.6; p.life += dt;
        p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 10) p.trail.shift();
        const col = p.bid ? "164,147,255" : "236,236,241";
        for (let k = 1; k < p.trail.length; k++) {
          const a = (k / p.trail.length) * 0.35;
          ctx.strokeStyle = `rgba(${col},${a})`; ctx.lineWidth = p.size * 0.8;
          ctx.beginPath(); ctx.moveTo(p.trail[k - 1]!.x, p.trail[k - 1]!.y); ctx.lineTo(p.trail[k]!.x, p.trail[k]!.y); ctx.stroke();
        }
        // orders are "sealed": drawn as tiny squares, not dots
        ctx.fillStyle = `rgba(${col},${p.bid ? 1 : 0.85})`;
        ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        if (d < P.r * 0.9) { ps.splice(i, 1); absorbed++; }
      }

      // batch clearing pulse
      if (t - lastBatch >= BATCH_MS) {
        lastBatch = t;
        if (absorbed > 0) {
          rings.push({ r: P.r, a: 0.55 });
          const n = Math.min(3, 1 + Math.floor(absorbed / 6));
          for (let k = 0; k < n; k++) rises.push({ x: P.x + (Math.random() - 0.5) * P.r, y: P.y - P.r * 0.6, a: 1, vy: 0.6 + Math.random() * 0.5 });
          absorbed = 0;
        }
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!; r.r += 1.6 * dt; r.a -= 0.012 * dt;
        if (r.a <= 0) { rings.splice(i, 1); continue; }
        ctx.strokeStyle = `rgba(164,147,255,${r.a})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(P.x, P.y, r.r, 0, Math.PI * 2); ctx.stroke();
      }
      // settled trades surface: rise and fade, drawn as open circles (public)
      for (let i = rises.length - 1; i >= 0; i--) {
        const s = rises[i]!; s.y -= s.vy * dt; s.a -= 0.008 * dt;
        if (s.a <= 0) { rises.splice(i, 1); continue; }
        ctx.strokeStyle = `rgba(63,191,140,${s.a})`; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(63,191,140,${s.a * 0.25})`;
        ctx.beginPath(); ctx.moveTo(s.x, s.y + 4); ctx.lineTo(s.x, s.y + 22); ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener("resize", resize);
    const onVis = () => {
      running = !document.hidden && !reduce;
      if (running) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf);
    };
    document.addEventListener("visibilitychange", onVis);
    if (reduce) {
      // static frame: draw the pool once
      running = true; frame(performance.now()); running = false; cancelAnimationFrame(raf);
    } else raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  return <canvas ref={ref} className={className} aria-hidden />;
}
