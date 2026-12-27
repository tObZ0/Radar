import type { SafetyItem } from "@/lib/types";

const MARK = {
  confirmed: ["Confirmed", "text-leaf", "M3 8.500 6.500 12 13 4.500"], pending: ["Pending", "text-soft", "M8 4v4l3 2"], note: ["Note", "text-ink", "M8 7v5M8 4v.5"], attention: ["Attention", "text-rust", "M8 3.500v5.500M8 12v.5"],
} as const;
export function SafetyList({ items }: { items: SafetyItem[] }) {
  return (
    <div data-testid="safety">
      <ul className="divide-y divide-line">
        {items.map((i) => {
          const [word, tone, d] = MARK[i.status];
          return (
            <li key={i.id} className="py-2.5 flex gap-3">
              <svg width="18" height="18" viewBox="0 0 16 16" className={`${tone} shrink-0 mt-0.5`} aria-hidden><circle cx="8" cy="8" r="7.300" fill="none" stroke="currentColor" strokeWidth="1.100" /><path d={d} fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" /></svg>
              <div className="min-w-0"><p className="font-medium text-[14px]">{i.label} <span className={`font-normal ${tone}`}>({word.toLowerCase()})</span></p><p className="text-soft text-[13px]">{i.detail}</p></div>
            </li>
          );
        })}
      </ul>
      <p className="text-[13px] text-soft mt-2">These checks report contract settings and balances. They do not mean the token is safe or a good purchase.</p>
    </div>
  );
}
