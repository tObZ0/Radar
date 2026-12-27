"use client";
import { useEffect, useRef } from "react";
import { hexToBytes, type Hex } from "viem";

/** Draws every byte of a signature as one diamond. 3,309 bytes, one mark each. */
export function SignatureField({ signature, ok }: { signature: Hex; ok: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const bytes = hexToBytes(signature);
    const draw = () => {
      const w = c.clientWidth, cell = Math.max(5, w / 92), cols = Math.floor(w / cell), rows = Math.ceil(bytes.length / cols);
      const h = rows * cell, k = Math.min(3, window.devicePixelRatio || 1);
      c.style.height = `${h}px`; c.width = w * k; c.height = h * k;
      const g = c.getContext("2d")!; g.scale(k, k); g.fillStyle = ok ? "#0b7564" : "#a83c1b";
      bytes.forEach((b, i) => {
        const x = (i % cols) * cell + cell / 2, y = Math.floor(i / cols) * cell + cell / 2, r = (0.18 + (b / 255) * 0.36) * cell;
        g.globalAlpha = 0.25 + (b / 255) * 0.75;
        g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.fill();
      });
    };
    draw();
    const o = new ResizeObserver(draw); o.observe(c.parentElement!); return () => o.disconnect();
  }, [signature, ok]);
  return <canvas ref={ref} className="w-full block" role="img" aria-label={`ML-DSA-65 signature, 3,309 bytes, ${ok ? "valid" : "rejected"}`} />;
}
