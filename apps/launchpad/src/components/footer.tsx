"use client";
import { useBlockNumber } from "wagmi";
import Link from "next/link";
import { LAUNCH_CHAIN } from "@/lib/chains";
import { AUDITED, AUDIT_REPORT_URL, LIVE } from "@/lib/contracts";
import { cn } from "@/lib/format";

export function Footer() {
  const { data: block, isError } = useBlockNumber({ chainId: LAUNCH_CHAIN.id, watch: true, query: { refetchInterval: 8000 } });
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-4 px-4 py-6 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="flex items-center gap-2">
            <span className={cn("size-1.5 rounded-full", isError ? "bg-danger" : block ? "bg-lime" : "bg-faint")} />
            {LAUNCH_CHAIN.name} RPC {isError ? "unreachable" : block ? <span className="num text-muted">#{block.toString()}</span> : "connecting…"}
          </span>
          <span>Contracts: {LIVE ? <span className="text-muted">configured</span> : <span className="text-warn">not deployed — demo mode</span>}</span>
          <span>{AUDITED ? <a href={AUDIT_REPORT_URL} target="_blank" rel="noreferrer" className="text-muted hover:text-fg">Audit report</a> : <span className="text-danger">Unaudited</span>}</span>
        </div>
        <div className="flex gap-5">
          <Link href="/learn#risks" className="hover:text-fg">Risk disclosures</Link>
          <Link href="/learn#contracts" className="hover:text-fg">Contracts</Link>
          <span>Independent launchpad. Not affiliated with Kinetiq or Montra.</span>
        </div>
      </div>
    </footer>
  );
}
