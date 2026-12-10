"use client";
/**
 * Background canvas: columns of hex digits climbing upward like hash chains being computed.
 * Colour shifts from Bitcoin orange at the bottom to quantum cyan at the top.
 * Pauses when off-screen or the tab is hidden; draws one still frame under reduced motion.
 */
import { useEffect, useRef } from "react";

const HEX = "0123456789abcdef";

export function HashField({ className = "", density = 1 }: { className?: string; density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const CELL = 18;
    let w = 0, h = 0, cols: { y: number; speed: number; len: number; on: boolean }[] = [];
    let running = true, visible = true, raf = 0, last = 0;

    function resize() {
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.ceil(w / CELL);
      cols = Array.from({ length: n }, () => spawn(true));
    }
    function spawn(initial: boolean) {
      return {
        y: initial ? Math.random() * h * 1.4 : h + Math.random() * h * 0.6,
        speed: 18 + Math.random() * 46,
        len: 4 + ((Math.random() * 12) | 0),
        on: Math.random() < 0.38 * density,
      };
    }
    function color(y: number, a: number) {
      // Interpolate #f7931a (bottom) → #3be3f0 (top).
      const t = Math.max(0, Math.min(1, 1 - y / h));
      const r = Math.round(247 + (59 - 247) * t), g = Math.round(147 + (227 - 147) * t), b = Math.round(26 + (240 - 26) * t);
      return `rgba(${r},${g},${b},${a})`;
    }
    function frame(t: number) {
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.font = `11px ui-monospace, Menlo, monospace`;
      ctx.textAlign = "center";
      cols.forEach((c, i) => {
        if (!c.on) { if (!reduce && Math.random() < 0.002) cols[i] = spawn(false); return; }
        c.y -= c.speed * dt;
        const x = i * CELL + CELL / 2;
        for (let k = 0; k < c.len; k++) {
          const y = c.y + k * CELL;
          if (y < -CELL || y > h + CELL) continue;
          const a = (k === 0 ? 0.55 : 0.22 * (1 - k / c.len)) * Math.min(1, y / 60);
          ctx.fillStyle = color(y, a);
          ctx.fillText(HEX[((x * 7 + Math.floor(y / CELL) * 13 + (k === 0 ? (t / 90) | 0 : 0)) & 15)]!, x, y);
        }
        if (c.y + c.len * CELL < 0) cols[i] = spawn(false);
      });
      if (running && visible && !reduce) raf = requestAnimationFrame(frame);
    }

    resize();
    frame(0);
    const ro = new ResizeObserver(() => { resize(); if (reduce) frame(0); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
    });
    io.observe(canvas);
    const onVis = () => { running = !document.hidden; if (running && visible && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, [density]);

  return <canvas ref={ref} className={`pointer-events-none ${className}`} aria-hidden />;
}
