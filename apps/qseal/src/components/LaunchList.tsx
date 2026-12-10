"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadLaunches, type LaunchRecord } from "@/lib/launches";
import { shortFingerprint } from "@/lib/seal";

export function LaunchList() {
  const [list, setList] = useState<LaunchRecord[] | null>(null);
  useEffect(() => setList(loadLaunches()), []);
  if (list === null) return null;
  if (list.length === 0)
    return (
      <p className="rounded-xl border border-line bg-panel-2 p-4 text-sm text-muted">
        No Qsealed launches from this browser yet. <Link href="/launch" className="text-q hover:underline">Launch one →</Link>
      </p>
    );
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-panel-2">
      {list.map((r) => (
        <li key={r.mint}>
          <Link href={`/launch/success?mint=${r.mint}`} className="flex items-center gap-3 p-4 hover:bg-panel">
            {r.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.image} alt="" className="h-9 w-9 rounded-lg object-cover" />
            ) : <div className="h-9 w-9 rounded-lg bg-line" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{r.name} <span className="font-mono text-muted">${r.symbol}</span></p>
              <p className="truncate font-mono text-xs text-muted">{r.mint}</p>
            </div>
            <span className="hidden font-mono text-xs text-btc sm:block">{shortFingerprint(r.certificate.fingerprint)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
