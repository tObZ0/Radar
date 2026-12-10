"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PAIR, SITE_URL, pumpCoinUrl, solscanTxUrl } from "@/lib/config";
import { findLaunch, type LaunchRecord } from "@/lib/launches";
import { digestToDigits, fromHex, shortFingerprint, verifyCertificate } from "@/lib/seal";
import { CopyField } from "./CopyField";
import { SealRosette } from "./SealRosette";
import { SealVisual } from "./SealVisual";
import { Scramble } from "./motion/Scramble";
import { ShareButtons } from "./ShareButtons";
import { Eyebrow } from "./ui";

export function LaunchSuccess() {
  const mint = useSearchParams().get("mint") ?? "";
  const [rec, setRec] = useState<LaunchRecord | null | undefined>(undefined);
  useEffect(() => setRec(findLaunch(mint) ?? null), [mint]);

  if (rec === undefined) return <p className="text-muted">Loading…</p>;
  if (rec === null)
    return (
      <div className="max-w-xl">
        <h1 className="text-2xl font-semibold">Launch not found on this device</h1>
        <p className="mt-2 text-muted">Launch records are stored in the browser that made them. Check the coin directly:</p>
        {mint && <a className="mt-4 inline-block text-q hover:underline" href={pumpCoinUrl(mint)} target="_blank" rel="noreferrer">Open on Pump.fun ↗</a>}
      </div>
    );

  const cert = rec.certificate;
  const valid = verifyCertificate(cert);
  const digits = digestToDigits(fromHex(cert.digest));

  function download() {
    const blob = new Blob([JSON.stringify(cert, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `qseal-${rec!.symbol}-${cert.fingerprint.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
      <div>
        <Eyebrow>Launched</Eyebrow>
        <div className="mt-4 flex items-center gap-4">
          {rec.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={rec.image} alt="" className="h-16 w-16 rounded-xl border border-line object-cover" />
          )}
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{rec.name}</h1>
            <p className="font-mono text-muted">${rec.symbol} · paired with {PAIR.symbol}</p>
          </div>
        </div>

        <div className="mt-8 grid gap-3">
          <CopyField label="Contract address" value={rec.mint} href={pumpCoinUrl(rec.mint)} />
          <CopyField label="Qseal fingerprint" value={cert.fingerprint} />
          <CopyField label="Launch transaction" value={rec.signature} href={solscanTxUrl(rec.signature)} />
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <a href={pumpCoinUrl(rec.mint)} target="_blank" rel="noreferrer" className="glow-btc inline-flex h-11 items-center rounded-xl bg-btc px-5 text-sm font-semibold text-ink">
            View on Pump.fun ↗
          </a>
          <button onClick={download} className="inline-flex h-11 items-center rounded-xl border border-line px-5 text-sm hover:border-q/60">
            Download seal certificate
          </button>
        </div>

        <div className="mt-8">
          <p className="mb-3 text-sm text-muted">Share</p>
          <ShareButtons
            text={`I just launched $${rec.symbol}, sealed with a hash-based Qseal (${shortFingerprint(cert.fingerprint)}) and paired with WBTC.`}
            url={`${(typeof window !== "undefined" ? window.location.origin : SITE_URL).replace(/\/$/, "")}/launch/success?mint=${rec.mint}`}
          />
        </div>
        <Link href="/launch" className="mt-8 inline-block text-sm text-q hover:underline">Launch another coin →</Link>
      </div>

      <div className="page-in glow-q h-fit rounded-2xl border border-q/40 bg-panel p-6" style={{ animationDelay: "150ms" }}>
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs text-muted">seal certificate</span>
          <span className={`font-mono text-xs ${valid ? "text-ok" : "text-bad"}`}>{valid ? "verified locally" : "verification failed"}</span>
        </div>
        <div className="mt-4 flex justify-center">
          <SealRosette digits={digits} fingerprint={cert.fingerprint} size={220} stamp />
        </div>
        <p className="mt-3 text-center font-mono text-2xl font-semibold text-btc"><Scramble value={shortFingerprint(cert.fingerprint)} duration={1000} /></p>
        <div className="mt-5"><SealVisual digits={digits} slow /></div>
        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Scheme</dt><dd className="truncate font-mono">{cert.scheme}</dd>
          <dt className="text-muted">Digest</dt><dd className="truncate font-mono">{cert.digest}</dd>
          <dt className="text-muted">Sealed</dt><dd className="font-mono">{new Date(cert.commitment.sealedAt).toLocaleString()}</dd>
          <dt className="text-muted">Creator</dt><dd className="truncate font-mono">{cert.commitment.creator}</dd>
        </dl>
      </div>
    </div>
  );
}
