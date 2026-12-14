"use client";
import { useEffect, useState } from "react";
import { Envelope } from "./envelope";
import { Flecks } from "./flecks";
import { Letter } from "./letter";

/** Homepage example of a red packet. Clearly marked as an example; amounts are illustrative. */
export function PacketTeaser() {
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(460);
  useEffect(() => {
    const f = () => setW(Math.min(460, window.innerWidth - 48));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  return (
    <div className="relative flex flex-col items-center">
      <div style={{ marginTop: open ? w * 0.36 : 0, transition: "margin 900ms cubic-bezier(.2,.8,.2,1) 700ms" }}>
        <Envelope width={w} tone="red" open={open} onSealClick={() => setOpen(true)} sealHint="Break the seal"
          letter={<Letter amount="7.42" asset="USDC" note="Happy new year, fam." from="Tobi" tag="Example">
            <span className="rounded-full bg-wax px-2.5 py-1 font-mono text-[10px] uppercase tracking-[.16em] text-paper">Luckiest so far</span>
          </Letter>} />
      </div>
      {open && <Flecks />}
      <div className="mt-8 h-6 text-sm text-faint">
        {open
          ? <button type="button" onClick={() => setOpen(false)} className="hover:text-ink">↺ Seal it again</button>
          : <span className="animate-pulse">Tap the gold seal</span>}
      </div>
    </div>
  );
}
