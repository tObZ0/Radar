"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { motion } from "framer-motion";
import { Check, Copy, RefreshCw } from "lucide-react";
import { Button, type ButtonProps } from "../button";
import { api } from "./api";
import { cn } from "@/lib/utils";

/** Re-render server data on an interval so live pages stay current without a full reload. */
export function AutoRefresh({ ms = 20_000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="sm" onClick={() => start(() => router.refresh())} disabled={pending} aria-label="Refresh">
      <RefreshCw className={cn(pending && "animate-spin")} /> Refresh
    </Button>
  );
}

export function Copy_({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={cn("inline-flex size-6 items-center justify-center rounded-md text-stone-2 transition-colors hover:bg-sunk hover:text-ink", className)}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      aria-label="Copy"
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}
export { Copy_ as CopyButton };

export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }} className={className}>
      {children}
    </motion.div>
  );
}

/** Button that calls an API, then refreshes server data. Errors are shown inline, never swallowed. */
export function ActionButton({ path, method = "POST", body, children, confirm, onDone, ...props }: Omit<ButtonProps, "onClick"> & { path: string; method?: string; body?: unknown; confirm?: string; onDone?: (r: unknown) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        {...props}
        disabled={busy || props.disabled}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          setBusy(true);
          setErr(null);
          try {
            const r = await api(path, { method, body: body ?? {} });
            onDone?.(r);
            router.refresh();
          } catch (e) {
            setErr(e instanceof Error ? e.message : "Failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <RefreshCw className="animate-spin" /> : null}
        {children}
      </Button>
      {err && <span className="max-w-xs text-xs text-rust">{err}</span>}
    </span>
  );
}
