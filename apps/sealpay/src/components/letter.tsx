import type { ReactNode } from "react";

/** What's written on the letter inside the envelope. */
export function Letter({ amount, asset, note, from, tag, children }: {
  amount: string; asset: string; note?: string; from?: string; tag?: string; children?: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col px-[7%] py-[6%]">
      <div className="flex items-start justify-between font-mono text-[10px] uppercase tracking-[.2em] text-[#8a7a66]">
        <span>Sealpay</span>
        {tag && <span className="rounded-full border border-[#b9a582] px-2 py-0.5">{tag}</span>}
      </div>
      <div className="mt-[4%] font-serif leading-none text-paper-ink" style={{ fontSize: "clamp(28px, 9cqw, 64px)" }}>
        {amount} <span className="italic text-wax">{asset}</span>
      </div>
      {note && <p className="mt-[3%] font-serif text-[clamp(14px,3.6cqw,24px)] italic leading-snug text-[#4a3d32]">“{note}”</p>}
      <div className="mt-auto flex items-end justify-between gap-3">
        <span className="font-serif text-[clamp(13px,3cqw,20px)] italic text-[#6b5b4b]">{from ? `— ${from}` : ""}</span>
        {children}
      </div>
    </div>
  );
}
