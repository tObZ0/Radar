"use client";
/**
 * "Q-Day" illustration. Clicking Simulate plays what a large quantum computer would do:
 *  - Shor's algorithm recovers an elliptic-curve private key from its public key → signatures forgeable
 *  - Grover's algorithm against SHA-256 needs ~2^128 evaluations → the hash seal holds
 * Purely an animation; it labels itself as such. Keys shown are random placeholders.
 */
import { useEffect, useRef, useState } from "react";
import { randomBytes, toHex } from "@/lib/seal";
import { Scramble } from "./motion/Scramble";

type Phase = "idle" | "running" | "done";
const RUN_MS = 2600;

export function QDay() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [p, setP] = useState(0);
  const [keys, setKeys] = useState({ pub: "02" + "·".repeat(30), priv: "", seal: "" });
  const raf = useRef(0);

  const fresh = () => ({ pub: "02" + toHex(randomBytes(15)), priv: toHex(randomBytes(16)), seal: toHex(randomBytes(16)) });
  useEffect(() => setKeys(fresh()), []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function run() {
    if (phase === "running") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setP(1); setPhase("done"); return; }
    setPhase("running");
    const start = performance.now();
    const tick = (t: number) => {
      const x = Math.min(1, (t - start) / RUN_MS);
      setP(x);
      if (x < 1) raf.current = requestAnimationFrame(tick);
      else setPhase("done");
    };
    raf.current = requestAnimationFrame(tick);
  }
  function reset() {
    cancelAnimationFrame(raf.current);
    setPhase("idle"); setP(0);
    setKeys(fresh());
  }

  const broken = phase === "done";
  // Grover progress is honest: after "the whole run", it has done a vanishing fraction of 2^128.
  const groverPct = (p * 1e-30).toExponential(1);

  return (
    <div>
      <div className="grid gap-4 md:grid-cols-2">
        {/* ---------- Elliptic curve ---------- */}
        <div className={`relative overflow-hidden rounded-2xl border bg-panel p-5 transition-colors duration-500 sm:p-6 ${broken ? "shake border-bad/60" : "border-line"}`}>
          {broken && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 400 260" preserveAspectRatio="none" aria-hidden>
              <path className="crack" d="M210 0 L196 52 L224 88 L188 140 L214 182 L190 260" fill="none" stroke="#f87171" strokeWidth="1.6" />
              <path className="crack" style={{ animationDelay: "120ms" }} d="M224 88 L282 104 L330 92 L400 120" fill="none" stroke="#f87171" strokeWidth="1.2" />
              <path className="crack" style={{ animationDelay: "220ms" }} d="M188 140 L120 152 L60 136 L0 160" fill="none" stroke="#f87171" strokeWidth="1.2" />
              <rect width="400" height="260" fill="#f87171" opacity=".05" />
            </svg>
          )}
          <div className="relative">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Elliptic-curve key</p>
              <span className="font-mono text-xs text-muted">secp256k1 · Ed25519</span>
            </div>
            <p className="mt-1 text-xs text-muted">Signs Bitcoin and Solana transactions today.</p>
            <dl className="mt-5 space-y-3 font-mono text-xs">
              <div><dt className="text-muted">public key</dt><dd className="mt-0.5 truncate">{keys.pub}</dd></div>
              <div>
                <dt className="text-muted">private key</dt>
                <dd className={`mt-0.5 truncate ${broken ? "text-bad" : ""}`}>
                  {phase === "idle" ? "•".repeat(32) : phase === "running" ? <Scramble key={Math.floor(p * 12)} value={keys.priv.toUpperCase()} duration={200} /> : keys.priv}
                </dd>
              </div>
            </dl>
            <Meter label="Shor's algorithm" value={p} color="bg-bad" detail={phase === "idle" ? "polynomial time" : `${Math.round(p * 100)}%`} />
            <p className={`mt-4 text-sm font-medium transition ${broken ? "text-bad" : "text-muted"}`}>
              {broken ? "Private key recovered. Signatures can be forged." : "Secure against classical computers."}
            </p>
          </div>
        </div>

        {/* ---------- Qseal ---------- */}
        <div className={`rounded-2xl border bg-panel p-5 transition-colors duration-500 sm:p-6 ${broken ? "shield-pulse border-ok/60" : "border-line"}`}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Qseal</p>
            <span className="font-mono text-xs text-muted">SHA-256 hash chains</span>
          </div>
          <p className="mt-1 text-xs text-muted">Security rests only on the hash function.</p>
          <dl className="mt-5 space-y-3 font-mono text-xs">
            <div><dt className="text-muted">fingerprint</dt><dd className="mt-0.5 truncate">{keys.seal || "…"}</dd></div>
            <div><dt className="text-muted">secret</dt><dd className="mt-0.5 truncate text-muted">{"0".repeat(32)} <span className="text-muted/60">(wiped after signing)</span></dd></div>
          </dl>
          <Meter label="Grover's search" value={0.004 * p} color="bg-ok" detail={phase === "idle" ? "needs ~2¹²⁸ steps" : `${groverPct}% of 2¹²⁸`} />
          <p className={`mt-4 text-sm font-medium transition ${broken ? "text-ok" : "text-muted"}`}>
            {broken ? "Seal holds. Nothing left to recover." : "Secure against classical and quantum computers."}
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          onClick={phase === "done" ? reset : run}
          disabled={phase === "running"}
          className="sheen inline-flex h-11 items-center gap-2 rounded-xl border border-q/50 bg-q-soft px-5 text-sm font-semibold text-q transition hover:bg-q/20 disabled:opacity-60"
        >
          <span className={`h-2 w-2 rounded-full ${phase === "running" ? "pulse-dot bg-bad" : "bg-q"}`} />
          {phase === "idle" ? "Simulate Q-Day" : phase === "running" ? "Running…" : "Reset"}
        </button>
        <p className="text-xs text-muted">An illustration. No quantum computer today can run Shor&apos;s algorithm at this scale.</p>
      </div>
    </div>
  );
}

function Meter({ label, value, color, detail }: { label: string; value: number; color: string; detail: string }) {
  return (
    <div className="mt-5">
      <div className="mb-1.5 flex justify-between font-mono text-[11px] text-muted">
        <span>{label}</span><span>{detail}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(value * 100, value > 0 ? 0.6 : 0)}%` }} />
      </div>
    </div>
  );
}
