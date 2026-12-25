import type { ReactNode } from "react";

export const Dot = ({ className = "bg-online" }: { className?: string }) => (
  <span aria-hidden className={`inline-block size-2 shrink-0 rounded-[2px] ${className}`} />
);

export const PixelTag = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-ink px-2 py-0.5 font-pixel text-[13px] uppercase tracking-wide text-lime ${className}`}>{children}</span>
);

export const Trait = ({ children }: { children: ReactNode }) => (
  <span className="rounded-full bg-violetsoft px-2.5 py-1 text-[13px] font-medium text-violetink">{children}</span>
);

export const ExampleTag = ({ className = "" }: { className?: string }) => (
  <span className={`rounded-full border border-line bg-white px-2 py-0.5 text-xs font-medium text-body ${className}`}>Example</span>
);

export const Ticker = ({ children, className = "" }: { children: string; className?: string }) => (
  <span className={`rounded-lg bg-limesoft px-2 py-1 font-mono text-[13px] font-semibold text-[#3f5510] ${className}`}>${children}</span>
);
