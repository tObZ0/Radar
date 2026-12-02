"use client";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Info, Loader2, X } from "lucide-react";
import { cn } from "@/lib/format";

type Kind = "success" | "error" | "info" | "pending";
type T = { id: number; kind: Kind; title: string; body?: string; href?: string };
const Ctx = createContext<{ push: (t: Omit<T, "id">) => number; update: (id: number, t: Partial<T>) => void; dismiss: (id: number) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const dismiss = useCallback((id: number) => setItems((x) => x.filter((t) => t.id !== id)), []);
  const schedule = useCallback((id: number, kind: Kind) => {
    if (kind !== "pending") setTimeout(() => dismiss(id), kind === "error" ? 9000 : 6000);
  }, [dismiss]);
  const push = useCallback((t: Omit<T, "id">) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { ...t, id }]);
    schedule(id, t.kind);
    return id;
  }, [schedule]);
  const update = useCallback((id: number, t: Partial<T>) => {
    setItems((x) => x.map((i) => (i.id === id ? { ...i, ...t } : i)));
    if (t.kind) schedule(id, t.kind);
  }, [schedule]);
  return (
    <Ctx.Provider value={{ push, update, dismiss }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto animate-fade rounded-xl border border-line bg-surface-2 p-3.5 shadow-2xl">
            <div className="flex gap-3">
              <span className={cn("mt-0.5", t.kind === "success" && "text-lime", t.kind === "error" && "text-danger", t.kind === "info" && "text-info", t.kind === "pending" && "text-muted")}>
                {t.kind === "success" ? <CheckCircle2 className="size-4" /> : t.kind === "error" ? <AlertTriangle className="size-4" /> : t.kind === "pending" ? <Loader2 className="size-4 animate-spin" /> : <Info className="size-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{t.title}</div>
                {t.body && <div className="mt-0.5 break-words text-xs text-muted">{t.body}</div>}
                {t.href && <a href={t.href} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-lime hover:underline">View on explorer</a>}
              </div>
              <button onClick={() => dismiss(t.id)} className="text-faint hover:text-fg" aria-label="Dismiss"><X className="size-3.5" /></button>
            </div>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("ToastProvider missing");
  return c;
}
