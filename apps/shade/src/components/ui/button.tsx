"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./states";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary:
    "bg-bone text-void shadow-[var(--shadow-button)] hover:bg-white active:bg-silver disabled:bg-steel disabled:text-mist disabled:shadow-none",
  secondary:
    "bg-charcoal text-bone shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_0_0_1px_rgb(235_235_240/0.08)] hover:bg-steel disabled:text-fog",
  outline: "border border-line-strong text-bone hover:border-silver/60 hover:bg-white/[0.03] disabled:text-fog",
  ghost: "text-silver hover:bg-white/[0.04] hover:text-bone disabled:text-fog",
  danger: "bg-bad/10 text-bad shadow-[inset_0_0_0_1px_rgb(232_176_174/0.25)] hover:bg-bad/15 disabled:opacity-50",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-[15px] gap-2.5 rounded-xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, disabled, className, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center font-medium tracking-tight transition-[background,color,box-shadow,transform] duration-200 ease-[var(--ease-out-quint)] active:scale-[0.985] disabled:cursor-not-allowed disabled:active:scale-100",
        variants[variant],
        sizes[size],
        className,
      )}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner className="size-3.5" />}
      {children}
    </button>
  );
});
