"use client";
/**
 * A real seal computed in the visitor's browser, re-sealed every few seconds over a sample
 * commitment. Each cycle is a fresh keypair, so the emblem, bars and fingerprint all change.
 * Pauses while hovered, off-screen or when the tab is hidden.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { PAIR } from "@/lib/config";
import { sealCommitment, shortFingerprint, verifyCertificate, type SealResult } from "@/lib/seal";
import { Scramble } from "./motion/Scramble";
import { SealRosette } from "./SealRosette";
import { SealVisual } from "./SealVisual";

const CYCLE_MS = 5200;

function demo(): SealResult {
  return sealCommitment({
    v: 1, name: "Example Coin", symbol: "EXAMPLE", description: "Sample commitment for the homepage demo.",
    imageSha256: "0".repeat(64), pair: PAIR.symbol, pairMint: PAIR.mint,
    creator: "11111111111111111111111111111111", mint: "11111111111111111111111111111111",
    sealedAt: new Date().toISOString(),
  });
}

export function HeroSeal() {
  const [seal, setSeal] = useState<SealResult | null>(null);
  const [valid, setValid] = useState(false);
  const [ms, setMs] = useState(0);
  const [count, setCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  const reseal = useCallback(() => {
    const t = performance.now();
    const s = demo();
    const ok = verifyCertificate(s.certificate);
    setMs(performance.now() - t);
    setSeal(s);
    setValid(ok);
    setCount((c) => c + 1);
  }, []);

  useEffect(reseal, [reseal]);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOnScreen(!!e?.isIntersecting));
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (paused || !onScreen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) reseal(); }, CYCLE_MS);
    return () => clearInterval(t);
  }, [paused, onScreen, reseal]);

  const fp = seal?.certificate.fingerprint;
  return (
    <div
      ref={ref}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="spot glow-q relative rounded-2xl border border-line bg-panel/90 p-5 backdrop-blur sm:p-6"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
          <span className={`h-1.5 w-1.5 rounded-full ${paused ? "bg-muted" : "pulse-dot bg-ok"}`} />
          {paused ? "paused" : "live"} · seal #{count} · computed in your browser
        </span>
        <button onClick={reseal} className="rounded-md border border-line px-2.5 py-1 text-xs text-muted transition hover:border-q/60 hover:text-text">
          Reseal
        </button>
      </div>

      <div className="flex justify-center py-2">
        <SealRosette key={fp ?? "idle"} digits={seal?.digits ?? null} fingerprint={fp} size={232} stamp={!!seal} />
      </div>

      <SealVisual key={`b-${fp ?? "idle"}`} digits={seal?.digits ?? null} compact idle />

      <div className="mt-4 grid gap-2.5 text-sm">
        <Row label="Fingerprint"><Scramble value={fp ? shortFingerprint(fp) : "QS1-····-····-····-····"} className="text-btc" /></Row>
        <Row label="Public key hash"><Scramble value={fp ? fp.slice(0, 24) + "…" : "…"} duration={900} /></Row>
        <Row label="Pair">{PAIR.symbol}</Row>
        <Row label="Verified"><span className={valid ? "text-ok" : ""}>{seal ? (valid ? `yes · ${ms.toFixed(1)} ms` : "no") : "…"}</span></Row>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line pt-2.5">
      <span className="text-muted">{label}</span>
      <span className="truncate font-mono">{children}</span>
    </div>
  );
}
