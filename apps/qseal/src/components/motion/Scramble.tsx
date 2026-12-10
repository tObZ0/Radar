"use client";
/**
 * Text that "decodes" from random hex into its value whenever the value changes,
 * resolving left to right. Characters outside [0-9A-Za-z] (dashes, spaces) are kept.
 */
import { useEffect, useRef, useState } from "react";

const HEX = "0123456789ABCDEF";

export function Scramble({ value, duration = 700, className = "" }: { value: string; duration?: number; className?: string }) {
  const [out, setOut] = useState(value);
  const raf = useRef(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setOut(value); return; }
    const start = performance.now();
    const lower = value === value.toLowerCase();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const settled = Math.floor(p * value.length);
      let s = "";
      for (let i = 0; i < value.length; i++) {
        const c = value[i]!;
        if (i < settled || !/[0-9a-z]/i.test(c)) s += c;
        else { const r = HEX[(Math.random() * 16) | 0]!; s += lower ? r.toLowerCase() : r; }
      }
      setOut(s);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration]);
  return <span className={className}>{out}</span>;
}
