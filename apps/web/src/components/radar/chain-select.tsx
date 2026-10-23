"use client";
import { CHAINS } from "@radar/chains";
import { NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function ChainSelect({ value, onChange, className, allowAll, id }: { value: string; onChange: (slug: string) => void; className?: string; allowAll?: boolean; id?: string }) {
  return (
    <NativeSelect id={id} aria-label="Network" value={value} onChange={(e) => onChange(e.target.value)} className={cn("min-w-36", className)}>
      {allowAll && <option value="">All networks</option>}
      {CHAINS.map((c) => (
        <option key={c.slug} value={c.slug}>
          {c.name}
          {c.testnet ? " (testnet)" : ""}
        </option>
      ))}
    </NativeSelect>
  );
}
