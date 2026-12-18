import { Tag } from "./ui";

export function KindTag({ k }: { k: string }) {
  const tone = k === "ETCHING" ? "bronze" : k === "BURN" || k === "CENOTAPH" ? "rust" : k === "MINT" ? "moss" : "neutral";
  return <Tag tone={tone}>{k.toLowerCase()}</Tag>;
}

export function CommitTag({ s }: { s: string }) {
  const map: Record<string, [string, "moss" | "amber" | "muted" | "rust"]> = {
    verified: ["verified", "moss"],
    not_required: ["not required", "muted"],
    historical: ["etched before indexing", "muted"],
    unverified: ["pending check", "amber"],
    failed: ["not verified", "rust"],
  };
  const [label, tone] = map[s] ?? (s.startsWith("failed:") ? [`failed: ${s.slice(7).replace(/_/g, " ")}`, "rust" as const] : [s, "muted" as const]);
  return <Tag tone={tone} title="Etching commitment check: the name commitment must be in a taproot input spent with at least 6 confirmations">{label}</Tag>;
}
