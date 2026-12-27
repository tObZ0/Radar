"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import type { PermitDomain } from "@/lib/permit";
import type { TermsJson } from "@/lib/types";
import { api } from "./providers";
import { Notice } from "./ui";

export interface Sample { terms: TermsJson; permitId: Hex; expiresAt: number; signature: Hex; publicKey: Hex; domain: PermitDomain }
export const useSample = () => useQuery({ queryKey: ["sample"], queryFn: () => api<Sample>("/api/permits/sample"), staleTime: Infinity });

/** A real signature checked in the visitor's browser. Editing a term makes the check fail. */
export function PermitDemo({ onCheck }: { onCheck?: (ok: boolean) => void }) {
  const q = useSample();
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
      setRes({ ok, ms: performance.now() - t }); onCheck?.(ok);
    });
    return () => { live = false; };
  }, [s, sell, onCheck]);
  if (q.error) return <Notice tone="bad" action={<button className="btn btn-quiet btn-small text-ink" onClick={() => q.refetch()}>Try again</button>}>The sample permit could not be loaded.</Notice>;
  if (!s || !res) return <div className="min-h-[132px]" role="status" aria-label="Loading" />;
  return (
    <div className="min-h-[132px]" data-testid="permit-demo">
      <div className="flex items-center justify-between gap-4">
        <div><h2 className="text-[17px]">Try to untie it</h2><p className="text-soft text-[14px]">Change the signed sell tax.</p></div>
        <div className="flex items-center rounded-full bg-page p-1 text-[17px]"><button className="step" aria-label="Lower sell tax" disabled={sell <= 1} onClick={() => setTax(sell - 1)}>−</button><span className="w-11 text-center font-medium">{sell}%</span><button className="step" aria-label="Raise sell tax" disabled={sell >= 5} onClick={() => setTax(sell + 1)}>+</button></div>
      </div>
      <p className="flex flex-wrap items-center gap-3 mt-4 text-[14px]"><span role="status" className={`rounded-full px-3 py-1 font-medium text-void ${res.ok ? "bg-accent" : "bg-rust"}`}>{res.ok ? "Signature valid" : "Rejected"}</span><span className="text-soft">{res.ok ? `Checked in your browser in ${res.ms.toFixed(0)} ms` : "These terms were never signed."}</span>{!res.ok && <button className="link" onClick={() => setTax(null)}>Undo</button>}</p>
    </div>
  );
}
