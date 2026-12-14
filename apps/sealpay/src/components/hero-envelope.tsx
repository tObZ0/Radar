"use client";
import { useEffect, useState } from "react";
import { Envelope } from "./envelope";
import { Letter } from "./letter";
import { Flecks } from "./flecks";

/** The homepage envelope: an example you can open and reseal. Clearly marked as an example. */
export function HeroEnvelope() {
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(520);
  useEffect(() => {
    const f = () => setW(Math.min(560, window.innerWidth - 48));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  return (
    <div className="relative flex flex-col items-center">
      <div className={open ? "" : "float"} style={{ marginTop: open ? w * 0.36 : 0, transition: "margin 900ms cubic-bezier(.2,.8,.2,1) 700ms" }}>
        <Envelope width={w} open={open} onSealClick={() => setOpen(true)} sealHint="Break the seal"
          letter={<Letter amount="25" asset="USDC" note="Dinner's on me. Thanks for tonight." from="Tobi" tag="Example" />} />
      </div>
      {open && <Flecks />}
      <div className="mt-8 h-6 text-sm text-faint">
        {open
          ? <button type="button" onClick={() => setOpen(false)} className="hover:text-ink">↺ Seal it again</button>
          : <span className="animate-pulse">Tap the seal to open it</span>}
      </div>
    </div>
  );
}
