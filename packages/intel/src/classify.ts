/**
 * Wallet behaviour classification. Every label is the output of an explicit,
 * measurable rule over indexed rune activity, carries a 0–100 score, the
 * thresholds it was tested against, and the transactions that satisfy it.
 * Labels that the index cannot evaluate (insufficient coverage) are reported
 * as `unevaluable` rather than silently omitted.
 */
import { ratio } from "./stats";

export const BLOCKS_PER_DAY = 144;

export type Label = "WHALE" | "EARLY_BUYER" | "ACCUMULATOR" | "DISTRIBUTOR" | "ACTIVE_TRADER" | "LONG_TERM_HOLDER" | "NEW_PARTICIPANT";

export const LABEL_NAMES: Record<Label, string> = {
  WHALE: "Whale",
  EARLY_BUYER: "Early Buyer",
  ACCUMULATOR: "Accumulator",
  DISTRIBUTOR: "Distributor",
  ACTIVE_TRADER: "Active Trader",
  LONG_TERM_HOLDER: "Long-term Holder",
  NEW_PARTICIPANT: "New Market Participant",
};

export const RULES = {
  whaleShare: 0.01, // ≥1% of a rune's circulating supply
  whaleTopRank: 10, // or top-10 holder of a rune with ≥ whaleMinHolders holders
  whaleMinHolders: 50,
  whaleShareMinHolders: 10, // the share test only counts in runes with a real holder base (an etcher owning 100% of a 1-holder rune is not a whale)
  earlyBlocks: BLOCKS_PER_DAY, // acquired within 1 day of etching
  earlyRank: 50, // or among the first 50 receivers
  windowBlocks: 30 * BLOCKS_PER_DAY,
  accumulatorMinInTxs: 3,
  accumulatorMinGrowth: 0.5, // balance grew ≥50% (or from zero) over the window
  distributorMinOutTxs: 2,
  distributorMinShed: 0.25, // net outflow ≥25% of the position held at window start
  traderBlocks: 7 * BLOCKS_PER_DAY,
  traderMinTxs: 10,
  longTermBlocks: 30 * BLOCKS_PER_DAY,
  newBlocks: 7 * BLOCKS_PER_DAY,
} as const;

export interface DeltaEvent {
  txid: string;
  runeId: string;
  height: number;
  delta: bigint;
}

export interface RuneFacts {
  id: string;
  spacedName: string;
  /** Height the rune was etched. */
  block: number;
  /** Circulating supply (minted − burned), raw units. */
  circulating: bigint;
  holders: number;
  /** Rune fully covered by the index (window mode: etched inside the window). */
  complete: boolean;
}

export interface WalletPosition {
  runeId: string;
  balance: bigint;
  /** Rank of this holder by balance (1 = largest). */
  rank: number | null;
  /** Order in which this owner first received the rune among all receivers (1 = first). */
  receiveRank: number | null;
}

export interface WalletInput {
  address: string;
  /** All indexed rune deltas for this owner, any order. */
  events: DeltaEvent[];
  positions: WalletPosition[];
  runes: Map<string, RuneFacts>;
  /** Latest indexed height (time reference). */
  tip: number;
  /** First height covered by the index. */
  indexStart: number;
}

export interface Evidence {
  text: string;
  runeId?: string;
  txid?: string;
  height?: number;
}

export interface Classification {
  label: Label;
  name: string;
  score: number;
  criteria: string;
  evidence: Evidence[];
}

export interface Unevaluable {
  label: Label;
  name: string;
  reason: string;
}

export interface ClassificationResult {
  labels: Classification[];
  unevaluable: Unevaluable[];
  metrics: {
    firstSeen: number | null;
    lastSeen: number | null;
    txCount: number;
    txCount7d: number;
    runesHeld: number;
    runesTouched: number;
  };
}

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));

export function classifyWallet(w: WalletInput): ClassificationResult {
  const labels: Classification[] = [];
  const unevaluable: Unevaluable[] = [];
  const events = [...w.events].sort((a, b) => a.height - b.height);
  const txs = new Set(events.map((e) => e.txid));
  const byRune = new Map<string, DeltaEvent[]>();
  for (const e of events) {
    const a = byRune.get(e.runeId) ?? [];
    a.push(e);
    byRune.set(e.runeId, a);
  }
  const firstSeen = events[0]?.height ?? null;
  const lastSeen = events.at(-1)?.height ?? null;
  const recent7 = events.filter((e) => e.height > w.tip - RULES.traderBlocks);
  const coverage = w.tip - w.indexStart + 1;

  // ── Whale
  {
    const ev: Evidence[] = [];
    let best = 0;
    for (const p of w.positions) {
      const r = w.runes.get(p.runeId);
      if (!r || p.balance <= 0n || r.circulating <= 0n) continue;
      const share = ratio(p.balance, r.circulating);
      const topRanked = p.rank !== null && p.rank <= RULES.whaleTopRank && r.holders >= RULES.whaleMinHolders;
      if ((share >= RULES.whaleShare && r.holders >= RULES.whaleShareMinHolders) || topRanked) {
        best = Math.max(best, Math.min(1, share / 0.1), topRanked ? 0.6 + (RULES.whaleTopRank - p.rank!) * 0.04 : 0);
        ev.push({ runeId: p.runeId, text: `Holds ${(share * 100).toFixed(2)}% of ${r.spacedName} circulating supply${p.rank ? ` (rank #${p.rank} of ${r.holders} holders)` : ""}${r.complete ? "" : " — partial coverage"}` });
      }
    }
    if (ev.length)
      labels.push({ label: "WHALE", name: LABEL_NAMES.WHALE, score: clamp(40 + best * 60), criteria: `≥${RULES.whaleShare * 100}% of the circulating supply of a rune with ≥${RULES.whaleShareMinHolders} holders, or top-${RULES.whaleTopRank} holder of a rune with ≥${RULES.whaleMinHolders} holders`, evidence: ev.slice(0, 8) });
  }

  // ── Early buyer
  {
    const ev: Evidence[] = [];
    let anyEvaluable = false;
    for (const [runeId, es] of byRune) {
      const r = w.runes.get(runeId);
      if (!r || !r.complete) continue;
      anyEvaluable = true;
      const first = es.find((e) => e.delta > 0n);
      if (!first) continue;
      const after = first.height - r.block;
      const pos = w.positions.find((p) => p.runeId === runeId);
      const rank = pos?.receiveRank ?? null;
      if (after <= RULES.earlyBlocks || (rank !== null && rank <= RULES.earlyRank))
        ev.push({ runeId, txid: first.txid, height: first.height, text: `First received ${r.spacedName} ${after} blocks after etching${rank ? ` (receiver #${rank})` : ""}` });
    }
    if (ev.length) labels.push({ label: "EARLY_BUYER", name: LABEL_NAMES.EARLY_BUYER, score: clamp(45 + ev.length * 10), criteria: `Acquired within ${RULES.earlyBlocks} blocks of etching or among the first ${RULES.earlyRank} receivers`, evidence: ev.slice(0, 8) });
    else if (!anyEvaluable && byRune.size) unevaluable.push({ label: "EARLY_BUYER", name: LABEL_NAMES.EARLY_BUYER, reason: "All of this wallet's runes were etched before the index start, so entry timing is unknown." });
  }

  // ── Accumulator / Distributor (per rune, over the trailing window)
  {
    const from = w.tip - RULES.windowBlocks;
    const acc: Evidence[] = [];
    const dist: Evidence[] = [];
    let accScore = 0, distScore = 0;
    for (const [runeId, es] of byRune) {
      const r = w.runes.get(runeId);
      const name = r?.spacedName ?? runeId;
      let before = 0n, inTx = 0, outTx = 0, net = 0n, inflow = 0n;
      const inTxs: DeltaEvent[] = [], outTxs: DeltaEvent[] = [];
      for (const e of es) {
        if (e.height <= from) before += e.delta;
        else {
          net += e.delta;
          if (e.delta > 0n) { inTx++; inflow += e.delta; inTxs.push(e); } else if (e.delta < 0n) { outTx++; outTxs.push(e); }
        }
      }
      if (inTx >= RULES.accumulatorMinInTxs && net > 0n) {
        const growth = before > 0n ? ratio(net, before) : Infinity;
        if (growth >= RULES.accumulatorMinGrowth) {
          accScore = Math.max(accScore, Math.min(1, inTx / 10) * 0.5 + Math.min(1, growth === Infinity ? 1 : growth / 3) * 0.5);
          acc.push({ runeId, txid: inTxs.at(-1)!.txid, text: `${name}: ${inTx} inbound txs, position ${before > 0n ? `+${(growth * 100).toFixed(0)}%` : "built from zero"} in the last ${RULES.windowBlocks / BLOCKS_PER_DAY} days` });
        }
      }
      if (outTx >= RULES.distributorMinOutTxs && net < 0n) {
        // share of everything held during the window (start balance + window inflows) that left
        const shed = ratio(-net, before + inflow || 1n);
        if (shed >= RULES.distributorMinShed) {
          distScore = Math.max(distScore, Math.min(1, outTx / 10) * 0.4 + Math.min(1, shed) * 0.6);
          dist.push({ runeId, txid: outTxs.at(-1)!.txid, text: `${name}: ${outTx} outbound txs, net outflow of ${(shed * 100).toFixed(0)}% of the position in the last ${RULES.windowBlocks / BLOCKS_PER_DAY} days` });
        }
      }
    }
    if (acc.length) labels.push({ label: "ACCUMULATOR", name: LABEL_NAMES.ACCUMULATOR, score: clamp(40 + accScore * 60), criteria: `≥${RULES.accumulatorMinInTxs} inbound txs and position growth ≥${RULES.accumulatorMinGrowth * 100}% over ${RULES.windowBlocks / BLOCKS_PER_DAY} days`, evidence: acc.slice(0, 8) });
    if (dist.length) labels.push({ label: "DISTRIBUTOR", name: LABEL_NAMES.DISTRIBUTOR, score: clamp(40 + distScore * 60), criteria: `≥${RULES.distributorMinOutTxs} outbound txs and net outflow ≥${RULES.distributorMinShed * 100}% of the position over ${RULES.windowBlocks / BLOCKS_PER_DAY} days`, evidence: dist.slice(0, 8) });
    if (coverage < RULES.windowBlocks) {
      const reason = `Index covers ${coverage} blocks, less than the ${RULES.windowBlocks}-block window; flows before the index start are not visible.`;
      if (!acc.length) unevaluable.push({ label: "ACCUMULATOR", name: LABEL_NAMES.ACCUMULATOR, reason });
      if (!dist.length) unevaluable.push({ label: "DISTRIBUTOR", name: LABEL_NAMES.DISTRIBUTOR, reason });
    }
  }

  // ── Active trader
  {
    const n = new Set(recent7.map((e) => e.txid)).size;
    const ins = recent7.some((e) => e.delta > 0n);
    const outs = recent7.some((e) => e.delta < 0n);
    if (n >= RULES.traderMinTxs && ins && outs)
      labels.push({
        label: "ACTIVE_TRADER",
        name: LABEL_NAMES.ACTIVE_TRADER,
        score: clamp(40 + Math.min(60, (n / (RULES.traderMinTxs * 4)) * 60)),
        criteria: `≥${RULES.traderMinTxs} rune transactions in 7 days with both inflows and outflows`,
        evidence: [{ text: `${n} rune transactions in the last 7 days across ${new Set(recent7.map((e) => e.runeId)).size} runes` }, ...recent7.slice(-3).map((e) => ({ txid: e.txid, runeId: e.runeId, height: e.height, text: e.delta > 0n ? "Inflow" : "Outflow" }))],
      });
  }

  // ── Long-term holder
  {
    const ev: Evidence[] = [];
    for (const p of w.positions) {
      if (p.balance <= 0n) continue;
      const es = byRune.get(p.runeId) ?? [];
      const lastOut = [...es].reverse().find((e) => e.delta < 0n);
      const firstIn = es.find((e) => e.delta > 0n);
      if (!firstIn) continue;
      const since = lastOut ? lastOut.height : firstIn.height;
      const held = w.tip - since;
      if (held >= RULES.longTermBlocks)
        ev.push({ runeId: p.runeId, txid: firstIn.txid, height: since, text: `${w.runes.get(p.runeId)?.spacedName ?? p.runeId}: no outflows for ${held} blocks (~${Math.round(held / BLOCKS_PER_DAY)} days)` });
    }
    if (ev.length) labels.push({ label: "LONG_TERM_HOLDER", name: LABEL_NAMES.LONG_TERM_HOLDER, score: clamp(50 + ev.length * 8), criteria: `Holds a position with no outflows for ≥${RULES.longTermBlocks} blocks (~30 days)`, evidence: ev.slice(0, 8) });
    else if (coverage < RULES.longTermBlocks)
      unevaluable.push({ label: "LONG_TERM_HOLDER", name: LABEL_NAMES.LONG_TERM_HOLDER, reason: `Index covers ${coverage} blocks; holding periods ≥${RULES.longTermBlocks} blocks cannot be observed yet.` });
  }

  // ── New participant
  {
    if (firstSeen !== null && firstSeen > w.tip - RULES.newBlocks) {
      if (firstSeen - w.indexStart >= RULES.newBlocks)
        labels.push({
          label: "NEW_PARTICIPANT",
          name: LABEL_NAMES.NEW_PARTICIPANT,
          score: clamp(100 - ((w.tip - firstSeen) / RULES.newBlocks) * 50),
          criteria: `First rune activity within the last ${RULES.newBlocks} blocks, with ≥${RULES.newBlocks} blocks of prior index coverage showing none`,
          evidence: [{ txid: events[0]!.txid, height: firstSeen, runeId: events[0]!.runeId, text: `First indexed rune activity at block ${firstSeen}` }],
        });
      else unevaluable.push({ label: "NEW_PARTICIPANT", name: LABEL_NAMES.NEW_PARTICIPANT, reason: "First activity falls too close to the index start to rule out earlier activity." });
    }
  }

  return {
    labels: labels.sort((a, b) => b.score - a.score),
    unevaluable,
    metrics: {
      firstSeen,
      lastSeen,
      txCount: txs.size,
      txCount7d: new Set(recent7.map((e) => e.txid)).size,
      runesHeld: w.positions.filter((p) => p.balance > 0n).length,
      runesTouched: byRune.size,
    },
  };
}
