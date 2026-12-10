"use client";
import { useState } from "react";

export function CopyField({ label, value, href, mono = true }: { label: string; value: string; href?: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-line bg-panel-2 p-3">
      <div className="mb-1 flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        <div className="flex gap-3">
          {href && (
            <a href={href} target="_blank" rel="noreferrer" className="hover:text-text">Open ↗</a>
          )}
          <button
            className="hover:text-text"
            onClick={async () => {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <div className={`break-all text-sm ${mono ? "font-mono" : ""}`}>{value}</div>
    </div>
  );
}
