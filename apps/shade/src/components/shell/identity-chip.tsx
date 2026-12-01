"use client";

import { Eye, Lock, Unlock } from "lucide-react";
import Link from "next/link";
import { useIdentity } from "@/hooks/use-identity";
import { cn } from "@/lib/cn";

export function IdentityChip() {
  const { session, lock } = useIdentity();
  if (session.status !== "unlocked") {
    return (
      <Link
        href="/app/identity"
        className="hidden items-center gap-2 rounded-full px-3 py-1.5 text-xs text-mist shadow-[inset_0_0_0_1px_rgb(235_235_240/0.08)] transition hover:text-bone sm:inline-flex"
      >
        <Lock className="size-3.5" /> Locked
      </Link>
    );
  }
  return (
    <button
      onClick={lock}
      title="Lock identity (wipes keys from memory)"
      className={cn(
        "group hidden items-center gap-2 rounded-full px-3 py-1.5 font-mono text-[11px] shadow-[inset_0_0_0_1px_rgb(235_235_240/0.1)] transition hover:bg-white/[0.04] sm:inline-flex",
        session.mode === "watch" ? "text-warn" : "text-bone",
      )}
    >
      {session.mode === "watch" ? <Eye className="size-3.5" /> : <Unlock className="size-3.5 group-hover:hidden" />}
      {session.mode === "full" && <Lock className="hidden size-3.5 group-hover:block" />}
      {session.fingerprint}
    </button>
  );
}
