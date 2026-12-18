/**
 * Deterministic observation and post composer. Writes in Scribe's voice using only the event's
 * facts. The optional LLM writer (ai/writer.ts) must pass `verifyGrounding` or this is used.
 */
import type { CandidateEvent, EvidenceRef } from "./detectors";
import { shortHash } from "./format";

export type ComposedObservation = {
  title: string;
  body: string;
  interpretation: string | null;
  post: string;
};

const CLOSERS = ["The network continues to write.", "Recorded.", "The ledger keeps the record.", "Observed and recorded."];

export function evidenceUrl(e: EvidenceRef, explorer = "https://mempool.space"): string | null {
  switch (e.kind) {
    case "tx":
      return `${explorer}/tx/${e.txid}`;
    case "block":
      return `${explorer}/block/${e.hash ?? e.height}`;
    case "address":
      return `${explorer}/address/${e.address}`;
    case "inscription":
      return `https://ordinals.com/inscription/${e.id}`;
    case "rune":
      return `https://ordinals.com/rune/${e.name ? e.name.replace(/•/g, "") : e.runeId}`;
    default:
      return null;
  }
}

function factLines(ev: CandidateEvent, max = 4) {
  return ev.facts
    .filter((f) => !/^(Transaction|Inscription ID|Rune ID)$/.test(f.label))
    .slice(0, max)
    .map((f) => `${f.label}: ${f.value}`);
}

const LEDES: Partial<Record<CandidateEvent["type"], (ev: CandidateEvent) => string>> = {
  RUNE_ETCHING: (ev) => `Another Rune has been etched into Bitcoin: ${fv(ev, "Rune")}.`,
  ETCHING_CLUSTER: (ev) => `${fv(ev, "Etchings")} Runes were etched in a single block.`,
  MINT_SURGE: (ev) => `Mints of ${fv(ev, "Rune")} are accelerating.`,
  RUNE_BURN: () => `Runes were sent to an OP_RETURN output and burned.`,
  CENOTAPH_CLUSTER: (ev) => `${fv(ev, "Cenotaphs")} malformed runestones were confirmed together.`,
  INSCRIPTION_SURGE: (ev) => `${fv(ev, "Inscriptions")} inscriptions were revealed in one block.`,
  LARGE_INSCRIPTION: (ev) => `A large inscription has been written to Bitcoin.`,
  PROTOCOL_DEPLOY: (ev) => `A ${fv(ev, "Protocol")} deploy inscription for ${fv(ev, "Ticker")} was revealed.`,
  LARGE_TRANSFER: (ev) => `${fv(ev, "Total output")} moved in a single transaction.`,
  CONSOLIDATION: (ev) => ev.headline + ".",
  EMPTY_BLOCK: (ev) => `Block ${fv(ev, "Block")} was mined with no transactions besides its coinbase.`,
  SLOW_BLOCK: (ev) => `${fv(ev, "Interval (header timestamps)")} passed before block ${fv(ev, "Block")}.`,
  DIFFICULTY_ADJUSTMENT: (ev) => `Mining difficulty has adjusted ${fv(ev, "Change")}.`,
  FEE_SPIKE: (ev) => `Fee pressure is rising: next-block estimates reached ${fv(ev, "Next-block fee estimate")}.`,
};

function fv(ev: CandidateEvent, label: string) {
  return ev.facts.find((f) => f.label === label)?.value ?? "—";
}

export function composeObservation(ev: CandidateEvent, seed = 0): ComposedObservation {
  const lede = (LEDES[ev.type] ?? ((e: CandidateEvent) => e.headline + "."))(ev);
  const tx = ev.evidence.find((e) => e.kind === "tx") as { txid: string } | undefined;
  const block = ev.evidence.find((e) => e.kind === "block") as { height: number } | undefined;
  const where = tx ? `The transaction ${shortHash(tx.txid)} is confirmed${block ? ` in block ${block.height.toLocaleString("en-US")}` : ""}.` : block ? `Block ${block.height.toLocaleString("en-US")} is confirmed.` : "";
  const body = [lede, where, factLines(ev, 8).join(". ") + "."].filter(Boolean).join(" ");
  const closer = CLOSERS[seed % CLOSERS.length]!;
  const url = evidenceUrl(tx ? { kind: "tx", txid: tx.txid } : block ? { kind: "block", height: block.height } : { kind: "source", name: "" });
  return { title: ev.headline, body, interpretation: ev.interpretation, post: fitPost([lede, factLines(ev, 3).join("\n"), closer], url) };
}

/** X counts every URL as 23 characters. */
export const X_LIMIT = 280;
export const xLength = (text: string) => text.replace(/https?:\/\/\S+/g, "x".repeat(23)).length;

export function fitPost(parts: string[], url: string | null): string {
  const tail = url ? `\n\n${url}` : "";
  const ps = [...parts];
  let text = ps.join("\n\n") + tail;
  while (xLength(text) > X_LIMIT && ps.length > 1) {
    // drop lines from the middle block first, then whole blocks
    const mid = ps[1]!.split("\n");
    if (ps.length >= 3 && mid.length > 1) ps[1] = mid.slice(0, -1).join("\n");
    else ps.splice(ps.length - 2, 1);
    text = ps.join("\n\n") + tail;
  }
  if (xLength(text) > X_LIMIT) text = text.slice(0, X_LIMIT - 1) + "…";
  return text;
}

/**
 * Grounding check for model-written text: every number and every hex identifier in `text`
 * must already appear in the facts. Returns the offending tokens (empty = grounded).
 */
export function verifyGrounding(text: string, ev: Pick<CandidateEvent, "facts" | "evidence" | "headline" | "interpretation">): string[] {
  const corpus = [ev.headline, ev.interpretation ?? "", ...ev.facts.map((f) => `${f.label} ${f.value}`), JSON.stringify(ev.evidence)].join(" ").toLowerCase();
  const normalizedCorpus = corpus.replace(/,/g, "");
  const bad: string[] = [];
  const stripUrls = text.replace(/https?:\/\/\S+/g, " ");
  for (const m of stripUrls.matchAll(/\b[0-9a-f]{12,64}\b/gi)) if (!corpus.includes(m[0].toLowerCase())) bad.push(m[0]);
  for (const m of stripUrls.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = m[0].replace(/,/g, "").replace(/\.0+$/, "");
    if (n.length <= 1) continue; // single digits ("1 block", "3 letters") are tolerated
    if (!normalizedCorpus.includes(n)) bad.push(m[0]);
  }
  return bad;
}
