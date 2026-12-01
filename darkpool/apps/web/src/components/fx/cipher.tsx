"use client";
import { useEffect, useState } from "react";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const rnd = (n: number) => Array.from({ length: n }, () => B64[(Math.random() * 64) | 0]).join("");

/** A block of ciphertext that keeps re-encrypting: what the intake API actually stores. */
export function CipherBlock({ lines = 7, width = 44 }: { lines?: number; width?: number }) {
  const [rows, setRows] = useState<string[]>(() => Array.from({ length: lines }, () => "·".repeat(width)));
  useEffect(() => {
    setRows(Array.from({ length: lines }, () => rnd(width)));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      setRows((r) => r.map((row) => row.split("").map((c) => (Math.random() < 0.06 ? B64[(Math.random() * 64) | 0] : c)).join("")));
    }, 90);
    return () => clearInterval(id);
  }, [lines, width]);
  return (
    <pre className="num overflow-hidden text-[11px] leading-[1.7] text-accent/80 sm:text-xs">
      {rows.map((r, i) => <div key={i} className="truncate">{r}</div>)}
    </pre>
  );
}
