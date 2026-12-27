"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import type { PermitDomain } from "@/lib/permit";
import type { TermsJson } from "@/lib/types";
import { api } from "./providers";
import { Notice } from "./ui";

interface Sample { terms: TermsJson; permitId: Hex; expiresAt: number; signature: Hex; publicKey: Hex; domain: PermitDomain }

/** A real signature checked in the visitor's browser. Editing a term makes the check fail. */
export function PermitDemo() {
  const q = useQuery({ queryKey: ["sample"], queryFn: () => api<Sample>("/api/permits/sample"), staleTime: Infinity });
  const [tax, setTax] = useState<number | null>(null);
  const [res, setRes] = useState<{ ok: boolean; ms: number } | null>(null);
  const s = q.data;
  const sell = tax ?? (s ? s.terms.sellTaxBps / 100 : 3);
  useEffect(() => {
    if (!s) return;
    let live = true;
    void import("@/lib/permit").then(({ hashTerms, permitDigest, verifyDigest }) => {
      if (!live) return;
      const digest = permitDigest(s.domain, hashTerms({ ...s.terms, sellTaxBps: sell * 100, target: BigInt(s.terms.target) }), s.permitId, BigInt(s.expiresAt));
      const t = performance.now(); const ok = verifyDigest(digest, s.signature, s.publicKey);
      setRes({ ok, ms: performance.now() - t });
    });
    return () => { live = false; };
  }, [s, sell]);
  if (q.error) return <Notice tone="bad" action={<button className="btn btn-quiet btn-small text-ink" onClick={() => q.refetch()}>Try again</button>}>The sample permit could not be loaded.</Notice>;
  if (!s || !res) return <div className="min-h-[84px]" role="status" aria-label="Loading" />;
  return (
    <div className="text-[13px] min-h-[84px]" data-testid="permit-demo">
      <div className="flex items-center gap-3"><h2 className="text-[13px] mr-auto">Change a signed term</h2><span className="text-soft">Sell tax</span>
        <span className="flex items-center"><button className="btn btn-quiet btn-small !px-0 w-7 pointer-coarse:w-11" aria-label="Lower sell tax" disabled={sell <= 1} onClick={() => setTax(sell - 1)}>−</button><span className="w-9 text-center">{sell}%</span><button className="btn btn-quiet btn-small !px-0 w-7 pointer-coarse:w-11" aria-label="Raise sell tax" disabled={sell >= 5} onClick={() => setTax(sell + 1)}>+</button></span>
      </div>
      {/* One tick per 53 bytes of the real signature. */}
      <svg viewBox="0 0 315 20" preserveAspectRatio="none" className={`w-full h-5 my-2.5 ${res.ok ? "text-accent" : "text-rust"}`} aria-hidden>{Array.from({ length: 63 }, (_, i) => { const v = parseInt(s.signature.slice(2 + i * 106, 4 + i * 106), 16) / 255, h = 3 + v * 15; return <rect key={i} x={i * 5} y={res.ok ? 10 - h / 2 : 9.5} width="1.5" height={res.ok ? h : 1} fill="currentColor" />; })}</svg>
      <p className="flex flex-wrap gap-x-3"><span role="status" className={res.ok ? "text-leaf" : "text-rust"}>{res.ok ? "Signature valid" : "Rejected: terms do not match the signature"}</span><span className="text-soft">{res.ms.toFixed(0)} ms</span>{!res.ok && <button className="link ml-auto" onClick={() => setTax(null)}>Undo</button>}</p>
    </div>
  );
}
