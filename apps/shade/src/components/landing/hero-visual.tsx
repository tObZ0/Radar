"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

/**
 * Illustration only: one pay link, a stream of unrelated-looking one-time addresses.
 * The hex strings are random decoration generated in the browser, not chain data.
 */
const randHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

type Ghost = { id: number; addr: string; angle: number };

export function HeroVisual() {
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  useEffect(() => {
    let id = 0;
    const tick = () =>
      setGhosts((g) => [...g.slice(-4), { id: id++, addr: `0x${randHex(2)}…${randHex(2)}`, angle: (id * 137.508 + 20) % 360 }]);
    tick();
    const t = setInterval(tick, 1600);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[520px]" aria-hidden>
      {/* orbits */}
      {[0.98, 0.74, 0.5].map((s, i) => (
        <div key={s} className="absolute inset-0 m-auto rounded-full border border-line" style={{ width: `${s * 100}%`, height: `${s * 100}%`, opacity: 1 - i * 0.2 }} />
      ))}
      <motion.div
        className="absolute inset-0 m-auto h-[98%] w-[98%] rounded-full"
        style={{ background: "conic-gradient(from 0deg, transparent 0 70%, rgb(255 255 255 / 0.12) 85%, transparent 100%)", maskImage: "radial-gradient(circle, transparent 69%, black 70%, black 71%, transparent 72%)" }}
        animate={{ rotate: 360 }}
        transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
      />
      {/* eclipse core */}
      <div className="absolute inset-0 m-auto size-[34%] rounded-full bg-[radial-gradient(circle_at_30%_75%,rgb(255_255_255/0.5),transparent_60%)] blur-2xl" />
      <div className="absolute inset-0 m-auto size-[30%] rounded-full bg-[linear-gradient(135deg,#fff,#c9cbd0_35%,#7d8087_60%,#e6e6e4)]" />
      <div className="absolute inset-0 m-auto size-[29%] translate-x-[5%] -translate-y-[5%] rounded-full bg-void shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]" />

      {/* the link */}
      <div className="absolute inset-x-0 top-[66%] mx-auto w-fit">
        <div className="surface-raised rounded-full px-4 py-2 font-mono text-[11px] text-silver">st:elysium:0x02…c4f9</div>
      </div>

      <AnimatePresence>
        {ghosts.map((g) => {
          const r = 41;
          const x = 50 + r * Math.cos((g.angle * Math.PI) / 180);
          const y = 50 + r * Math.sin((g.angle * Math.PI) / 180);
          return (
            <motion.div
              key={g.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${x}%`, top: `${y}%` }}
              initial={{ opacity: 0, scale: 0.6, filter: "blur(6px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 0.9, filter: "blur(4px)" }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="whitespace-nowrap rounded-full bg-charcoal/90 px-3 py-1.5 font-mono text-[11px] text-bone shadow-[var(--shadow-panel)] backdrop-blur">
                {g.addr}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
