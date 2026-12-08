import type { LabelKey } from "@radar/dna";

export const LABELS: { key: LabelKey; label: string; blurb: string }[] = [
  { key: "early-accumulator", label: "Early Accumulator", blurb: "Repeatedly builds positions in tokens shortly after they first trade, over several buys." },
  { key: "momentum-trader", label: "Momentum Trader", blurb: "Buys after strong recent price moves and exits within days to weeks." },
  { key: "swing-trader", label: "Swing Trader", blurb: "Closes most positions within days to a few weeks." },
  { key: "long-term-holder", label: "Long-Term Holder", blurb: "Median holding period is months, with few exits." },
  { key: "high-frequency-trader", label: "High-Frequency Trader", blurb: "Many trades per week with holding periods measured in hours." },
  { key: "smart-money-candidate", label: "Smart Money Candidate", blurb: "Sustained profitability plus repeated early entries across a meaningful sample. A candidate, not a verdict." },
  { key: "opportunistic-trader", label: "Opportunistic Trader", blurb: "Irregular bursts of activity across many unrelated tokens." },
  { key: "consistent-seller", label: "Consistent Seller", blurb: "Distributes positions through multiple sells rather than single exits." },
  { key: "low-activity", label: "Low-Activity Wallet", blurb: "Too little trading activity to characterise behaviour with confidence." },
];
export const labelText = (k: string) => LABELS.find((l) => l.key === k)?.label ?? k;
