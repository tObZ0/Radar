import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const badge = cva("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none", {
  variants: {
    tone: {
      neutral: "bg-surface-2 text-muted border border-border",
      green: "bg-primary-soft text-ok",
      warn: "bg-warn/15 text-warn",
      danger: "bg-danger/15 text-danger",
      info: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...p} />;
}
