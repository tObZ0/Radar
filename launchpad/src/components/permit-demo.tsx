"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import type { PermitDomain } from "@/lib/permit";
import type { TermsJson } from "@/lib/types";
import { api } from "./providers";
import { SignatureField } from "./signature-field";
import { Loading, Notice } from "./ui";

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
  if (!s || !res) return <div className="card p-5 min-h-[420px]"><Loading rows={4} /></div>;
  return (
    <div className={`card overflow-hidden transition-colors ${res.ok ? "" : "border-rust"}`} data-testid="permit-demo">
      <div className="p-5">
        <h2 className="text-[18px]">Change a signed term</h2>
        <p className="text-soft text-[14px] mt-1">This permit was signed for a 3% sell tax. Your browser checks it as you edit.</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[14px] items-center">
          <dt className="text-soft">Supply</dt><dd>1,000,000,000</dd>
          <dt className="text-soft">Launch type</dt><dd>Taxed curve</dd>
          <dt className="text-soft">Buy tax</dt><dd>2%</dd>
          <dt className="text-soft">Sell tax</dt>
          <dd className="flex items-center gap-2">
            <button className="btn btn-quiet !min-h-9 !px-0 w-9" aria-label="Lower sell tax" disabled={sell <= 1} onClick={() => setTax(sell - 1)}>−</button>
            <span className={`font-semibold w-9 text-center ${res.ok ? "" : "text-rust"}`}>{sell}%</span>
            <button className="btn btn-quiet !min-h-9 !px-0 w-9" aria-label="Raise sell tax" disabled={sell >= 5} onClick={() => setTax(sell + 1)}>+</button>
            {!res.ok && <button className="link text-[14px] ml-1" onClick={() => setTax(null)}>Undo</button>}
          </dd>
        </dl>
      </div>
      <div className="px-5 pb-3"><SignatureField signature={s.signature} ok={res.ok} /></div>
      <p role="status" className={`px-5 py-3 text-[14px] font-medium ${res.ok ? "bg-leaf-tint text-leaf" : "bg-rust-tint text-rust"}`}>{res.ok ? "Signature valid for these terms" : "Rejected: the terms no longer match the signature"} <span className="font-normal">({res.ms.toFixed(0)} ms)</span></p>
    </div>
  );
}
