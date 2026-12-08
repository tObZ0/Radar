"use client";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { useApi } from "@/lib/client/api";
import { short } from "@/lib/utils";
import { walletHref } from "./bits";

export function DemoWallets({ compact }: { compact?: boolean }) {
  const { data } = useApi<{ address: string; label: string; persona: string }[]>(["demo-wallets"], "/api/demo", { staleTime: Infinity });
  if (!data?.length) return null;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-muted">
        <FlaskConical className="size-3 text-demo" /> Demo wallets (synthetic data, clearly labelled):
      </div>
      <div className="flex flex-wrap gap-1.5">
        {data.slice(0, compact ? 5 : 9).map((w) => (
          <Link key={w.address} href={walletHref("demo", w.address)} className="rounded-md border border-line bg-panel-2 px-2 py-1 text-[11.5px] text-fg-2 transition-colors hover:border-demo/40 hover:text-fg">
            {w.label}
            <span className="mono ml-1.5 text-[10.5px] text-faint">{short(w.address, 4)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
