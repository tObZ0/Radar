"use client";
/** A real seal computed in the visitor's browser on load, over a sample commitment. */
import { useEffect, useState } from "react";
import { PAIR } from "@/lib/config";
import { sealCommitment, shortFingerprint, verifyCertificate, type SealResult } from "@/lib/seal";
import { SealVisual } from "./SealVisual";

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
  const [ms, setMs] = useState(0);
  const [key, setKey] = useState(0);

  function reseal() {
    const t = performance.now();
    const s = demo();
    setMs(performance.now() - t);
    setSeal(s);
    setKey((k) => k + 1);
  }
  useEffect(reseal, []);

  const valid = seal ? verifyCertificate(seal.certificate) : false;
  return (
    <div className="glow-q rounded-2xl border border-line bg-panel/90 p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-muted">live seal · computed in your browser</span>
        <button onClick={reseal} className="rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:text-text">Reseal</button>
      </div>
      <SealVisual key={key} digits={seal?.digits ?? null} idle />
      <div className="mt-5 grid gap-3 text-sm">
        <Row label="Fingerprint" value={seal ? shortFingerprint(seal.certificate.fingerprint) : "…"} accent />
        <Row label="Public key hash" value={seal ? seal.certificate.fingerprint.slice(0, 32) + "…" : "…"} />
        <Row label="Pair" value={`${PAIR.symbol}`} />
        <Row label="Verified" value={seal ? (valid ? `yes · ${ms.toFixed(1)} ms` : "no") : "…"} ok={valid} />
      </div>
    </div>
  );
}

function Row({ label, value, accent, ok }: { label: string; value: string; accent?: boolean; ok?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line pt-3">
      <span className="text-muted">{label}</span>
      <span className={`truncate font-mono ${accent ? "text-btc" : ok ? "text-ok" : ""}`}>{value}</span>
    </div>
  );
}
