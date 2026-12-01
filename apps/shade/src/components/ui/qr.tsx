"use client";

import { encodeQR } from "qr";
import { useMemo } from "react";
import { cn } from "@/lib/cn";

/** QR code drawn as rounded modules on a light plate (scanners need contrast). */
export function QRCode({ value, className, label }: { value: string; className?: string; label?: string }) {
  const { size, path } = useMemo(() => {
    const m = encodeQR(value, "raw", { ecc: "medium", border: 0 });
    let d = "";
    for (let y = 0; y < m.length; y++) {
      const row = m[y]!;
      for (let x = 0; x < row.length; x++) if (row[x]) d += `M${x + 0.1},${y + 0.1}h0.8v0.8h-0.8z`;
    }
    return { size: m.length, path: d };
  }, [value]);
  const pad = 3;
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${size + pad * 2} ${size + pad * 2}`}
      className={cn("rounded-2xl bg-[#f3f3f1]", className)}
      role="img"
      aria-label={label ?? "QR code"}
      shapeRendering="crispEdges"
    >
      <path d={path} fill="#09090b" />
    </svg>
  );
}
