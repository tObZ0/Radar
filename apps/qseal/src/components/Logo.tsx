import { SealMark } from "./SealMark";

/** Wordmark: the seal mark plus "Qseal". */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`group inline-flex items-center gap-2.5 ${className}`}>
      <SealMark size={28} className="transition-transform duration-700 ease-out group-hover:rotate-[30deg]" />
      <span className="text-[17px] font-semibold tracking-[-0.01em]">Qseal</span>
    </span>
  );
}
