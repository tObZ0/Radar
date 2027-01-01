"use client";
import { useEffect, useRef } from "react";

const CELL = 6;

/** Draws real bytes, one square each, from dark (0) through violet to ice blue (255). */
export function ByteMap({ bytes, flipped, onPick, label }: { bytes: Uint8Array; flipped?: number | null; onPick?: (index: number) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const cols = Math.max(1, Math.floor(canvas.parentElement!.clientWidth / CELL));
      const rows = Math.ceil(bytes.length / cols);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = cols * CELL * dpr;
      canvas.height = rows * CELL * dpr;
      canvas.style.width = `${cols * CELL}px`;
      canvas.style.height = `${rows * CELL}px`;
      const ctx = canvas.getContext("2d")!;
      ctx.scale(dpr, dpr);
      bytes.forEach((b, i) => {
        const t = b / 255;
        const mix = (a: number, v: number, c: number) => Math.round(t < 0.5 ? a + (v - a) * t * 2 : v + (c - v) * (t - 0.5) * 2);
        ctx.fillStyle = `rgb(${mix(26, 116, 166)} ${mix(26, 71, 228)} ${mix(36, 255, 255)})`;
        ctx.fillRect((i % cols) * CELL, Math.floor(i / cols) * CELL, CELL - 1, CELL - 1);
      });
      if (flipped != null) {
        ctx.fillStyle = "#ff8a93";
        ctx.fillRect((flipped % cols) * CELL - 2, Math.floor(flipped / cols) * CELL - 2, CELL + 3, CELL + 3);
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas.parentElement!);
    return () => observer.disconnect();
  }, [bytes, flipped]);

  return (
    <div className="w-full overflow-hidden">
      <canvas
        ref={ref}
        role="img"
        aria-label={label}
        className={onPick ? "cursor-crosshair" : undefined}
        onClick={(e) => {
          if (!onPick) return;
          const box = e.currentTarget.getBoundingClientRect();
          const cols = Math.round(box.width / CELL);
          const i = Math.floor((e.clientY - box.top) / CELL) * cols + Math.floor((e.clientX - box.left) / CELL);
          if (i >= 0 && i < bytes.length) onPick(i);
        }}
      />
    </div>
  );
}
