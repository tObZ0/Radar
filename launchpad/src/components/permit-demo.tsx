"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import type { PermitDomain } from "@/lib/permit";
import type { TermsJson } from "@/lib/types";
import { api } from "./providers";
import { Plant } from "./plant";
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
  if (!s || !res) return <div className="min-h-[460px]" role="status" aria-label="Loading" />;
  return (
    <div className="grid sm:grid-cols-[minmax(0,1fr)_230px] gap-6 sm:items-end" data-testid="permit-demo">
      <Plant seed={s.signature.slice(0, 200)} kind="taxed" progress={1} bloom rows={22} animate wilt={!res.ok} className="w-full h-[340px] sm:h-[560px] max-sm:order-2 max-sm:mt-4" />
      <div className="pt-10 sm:pt-0 sm:pb-16">
        <h2 className="text-[20px]">Try to change a signed term</h2>
        <p className="text-soft text-[14px] mt-2">This plant grew from a real ML-DSA-65 signature over the terms below. Your browser checks it as you edit.</p>
        <dl className="mt-4 text-[14px]">
          {[["Supply", "1,000,000,000"], ["Launch type", "Taxed curve"], ["Buy tax", "2%"]].map(([k, v]) => <div key={k} className="flex justify-between py-1.5 border-t border-white/20"><dt className="text-soft">{k}</dt><dd>{v}</dd></div>)}
          <div className="flex justify-between items-center py-2 border-y border-white/20"><dt className="text-soft">Sell tax</dt>
            <dd className="flex items-center gap-1.5">
              <button className="btn btn-quiet !min-h-9 !px-0 w-9" aria-label="Lower sell tax" disabled={sell <= 1} onClick={() => setTax(sell - 1)}>−</button>
              <span className="font-semibold w-9 text-center">{sell}%</span>
              <button className="btn btn-quiet !min-h-9 !px-0 w-9" aria-label="Raise sell tax" disabled={sell >= 5} onClick={() => setTax(sell + 1)}>+</button>
            </dd></div>
        </dl>
        <div className="mt-3 min-h-[72px] text-[14px]">
          <p role="status" className={`font-semibold ${res.ok ? "text-[#b9e6b5]" : "text-[#ffb59c]"}`}>{res.ok ? "Signature valid for these terms" : "Rejected: the terms no longer match the signature"} <span className="font-normal">({res.ms.toFixed(0)} ms)</span></p>
          {!res.ok && <button className="underline underline-offset-4 mt-1" onClick={() => setTax(null)}>Undo</button>}
        </div>
      </div>
    </div>
  );
}
