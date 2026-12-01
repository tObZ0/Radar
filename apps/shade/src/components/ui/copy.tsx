"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

export async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
}

export function CopyButton({ value, label = "Copy", className, compact }: { value: string; label?: string; className?: string; compact?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await copyText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg text-xs text-mist transition hover:text-bone",
        compact ? "p-1.5 hover:bg-white/5" : "px-2.5 py-1.5 shadow-[inset_0_0_0_1px_rgb(235_235_240/0.08)] hover:bg-white/[0.04]",
        className,
      )}
      aria-label={compact ? label : undefined}
    >
      {done ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
      {!compact && <span>{done ? "Copied" : label}</span>}
    </button>
  );
}
