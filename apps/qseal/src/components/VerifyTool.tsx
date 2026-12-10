"use client";
/** Paste a Qseal certificate and verify it locally. No network calls. */
import { useState } from "react";
import { shortFingerprint, verifyCertificate, type SealCertificate } from "@/lib/seal";

export function VerifyTool() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<null | { ok: boolean; msg: string }>(null);

  function run() {
    try {
      const cert = JSON.parse(text) as SealCertificate;
      const ok = verifyCertificate(cert);
      setResult(
        ok
          ? { ok, msg: `Valid seal ${shortFingerprint(cert.fingerprint)} for ${cert.commitment.name} ($${cert.commitment.symbol}), mint ${cert.commitment.mint}.` }
          : { ok, msg: "Invalid. The signature does not match this fingerprint and commitment." },
      );
    } catch {
      setResult({ ok: false, msg: "That is not a Qseal certificate (JSON could not be parsed)." });
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-panel p-5">
      <label htmlFor="cert" className="text-sm font-medium">Verify a seal certificate</label>
      <p className="mt-1 text-sm text-muted">Paste the JSON downloaded after a launch. Verification runs entirely in your browser.</p>
      <textarea
        id="cert"
        value={text}
        onChange={(e) => { setText(e.target.value); setResult(null); }}
        rows={5}
        placeholder='{"scheme":"qseal-wots-sha256-w16-v1", ...}'
        className="mt-3 w-full rounded-xl border border-line bg-panel-2 p-3 font-mono text-xs outline-none focus:border-q/60"
      />
      <div className="mt-3 flex items-center gap-3">
        <button onClick={run} disabled={!text.trim()} className="rounded-lg bg-q px-4 py-2 text-sm font-medium text-ink disabled:opacity-40">
          Verify
        </button>
        {result && <p className={`text-sm ${result.ok ? "text-ok" : "text-bad"}`}>{result.msg}</p>}
      </div>
    </div>
  );
}
