"use client";
import { WalletSearch } from "@/components/dna/wallet-search";

export function Topbar() {
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-4 border-b border-line bg-bg/90 px-5 backdrop-blur">
      <WalletSearch compact className="w-full max-w-[560px]" />
      <div className="ml-auto hidden items-center gap-3 text-[11px] text-faint md:flex">
        <span>Read-only · public chain data · no wallet connection required</span>
      </div>
    </header>
  );
}
