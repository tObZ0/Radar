"use client";
import { useEffect, useRef, useState } from "react";

const GLYPHS = "▓▒░█#$%&@0123456789abcdef<>/\\|*+=";

/** Text that "decrypts" from ciphertext glyphs into the real string. */
export function Scramble({ text, delay = 0, speed = 28, className }: { text: string; delay?: number; speed?: number; className?: string }) {
  const [out, setOut] = useState(text);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0, id = 0;
    const total = text.length;
    const tick = () => {
      frame++;
      const revealed = Math.floor(frame / 2);
      setOut(text.split("").map((ch, i) => (ch === " " || i < revealed ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(""));
      if (revealed < total) id = window.setTimeout(tick, speed);
    };
    setOut(text.replace(/\S/g, () => GLYPHS[(Math.random() * GLYPHS.length) | 0]!));
    const start = window.setTimeout(tick, delay);
    return () => { clearTimeout(start); clearTimeout(id); };
  }, [text, delay, speed]);
  return <span className={className} aria-label={text}>{out}</span>;
}
