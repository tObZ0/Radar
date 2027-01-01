"use client";
import * as T from "@radix-ui/react-tooltip";
import { useState, type ReactNode } from "react";

/** A technical term with a plain-language explanation on hover, focus or tap. */
export function Term({ children, hint }: { children: ReactNode; hint: string }) {
  const [open, setOpen] = useState(false);
  return (
    <T.Provider delayDuration={150}>
      <T.Root open={open} onOpenChange={setOpen}>
        <T.Trigger asChild>
          <button type="button" onClick={(e) => { e.preventDefault(); setOpen(true); }} className="cursor-help underline decoration-muted decoration-dotted underline-offset-4">
            {children}
          </button>
        </T.Trigger>
        <T.Portal>
          <T.Content sideOffset={6} collisionPadding={16} className="z-50 max-w-72 rounded-lg border border-border-strong bg-surface-2 px-3 py-2 text-[13px] leading-5 text-fg">
            {hint}
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}
