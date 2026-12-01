"use client";

import { motion } from "framer-motion";
import { useId } from "react";
import { cn } from "@/lib/cn";

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  className?: string;
}) {
  const layoutId = useId();
  return (
    <div role="tablist" className={cn("inline-flex rounded-xl bg-ink p-1 shadow-[inset_0_0_0_1px_rgb(235_235_240/0.07)]", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn("relative rounded-lg px-3.5 py-1.5 text-[13px] transition-colors", active ? "text-bone" : "text-mist hover:text-silver")}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-lg bg-steel shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
                transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
