/**
 * Significance detectors. Each returns candidate events with a score (0–100), verified facts
 * and on-chain evidence. Events under the observation threshold are recorded as routine and
 * never produce an observation — Scribe stays quiet when nothing meaningful happened.
 */
import type { BlockIntel } from "./block-analysis";
import { minimumNameLength } from "../runes/name";
import { bitsToDifficulty } from "../bitcoin/tx";
import { formatRuneAmount, formatBtc, formatInt } from "./format";

export type EvidenceRef =
  | { kind: "block"; height: number; hash?: string }
  | { kind: "tx"; txid: string; height?: number }
  | { kind: "rune"; runeId: string; name?: string }
  | { kind: "inscription"; id: string }
  | { kind: "address"; address: string }
  | { kind: "source"; name: string; detail?: string };

export type Fact = { label: string; value: string };

export type EventType =
  | "RUNE_ETCHING"
  | "ETCHING_CLUSTER"
  | "MINT_SURGE"
  | "RUNE_BURN"
  | "CENOTAPH_CLUSTER"
  | "INSCRIPTION_SURGE"
  | "LARGE_INSCRIPTION"
  | "PROTOCOL_DEPLOY"
  | "LARGE_TRANSFER"
  | "CONSOLIDATION"
  | "EMPTY_BLOCK"
  | "SLOW_BLOCK"
  | "DIFFICULTY_ADJUSTMENT"
  | "FEE_SPIKE";

export type CandidateEvent = {
  type: EventType;
  /** Stable key for duplicate detection (unique in the database). */
  subjectKey: string;
  score: number;
  height: number | null;
  headline: string;
  facts: Fact[];
  /** Interpretation is kept separate from facts and must be conservative. */
  interpretation: string | null;
  evidence: EvidenceRef[];
  data: Record<string, unknown>;
};

export type DetectorConfig = {
  etchingClusterMin: number;
  mintSurgeMin: number; // mints of one rune in the window
  mintSurgeRatio: number; // window vs baseline per-window average
  mintWindowBlocks: number;
  inscriptionSurgeRatio: number;
  inscriptionSurgeMin: number;
  largeInscriptionBytes: number;
  largeTransferBtc: number;
  slowBlockMinutes: number;
  feeSpikeMinRate: number;
  feeSpikeRatio: number;
  cenotaphClusterMin: number;
};

export const DEFAULT_DETECTOR_CONFIG: DetectorConfig = {
  etchingClusterMin: 15,
  mintSurgeMin: 100,
  mintSurgeRatio: 4,
  mintWindowBlocks: 6,
  inscriptionSurgeRatio: 3,
  inscriptionSurgeMin: 2000,
  largeInscriptionBytes: 250_000,
  largeTransferBtc: 1000,
  slowBlockMinutes: 60,
  feeSpikeMinRate: 25,
  feeSpikeRatio: 3,
  cenotaphClusterMin: 25,
};

export type RuneMeta = { runeId: string; spacedName: string; symbol: string | null; divisibility: number };

export type BlockContext = {
  prevBlock: { height: number; time: number; bits: number } | null;
  /** Average inscriptions per block over the trailing baseline (null if not enough history). */
  inscriptionBaseline: number | null;
  /** Mints per rune in the current window (including this block) and per-window baseline. */
  mintWindows: { runeId: string; windowMints: number; baselinePerWindow: number | null; meta: RuneMeta | null }[];
  runeMeta: (runeId: string) => RuneMeta | null;
};

const blockEv = (i: BlockIntel): EvidenceRef => ({ kind: "block", height: i.height, hash: i.hash });

export function detectBlockEvents(intel: BlockIntel, ctx: BlockContext, cfg: DetectorConfig = DEFAULT_DETECTOR_CONFIG): CandidateEvent[] {
  const out: CandidateEvent[] = [];
  const h = intel.height;

  // ── Rune etchings ────────────────────────────────────────────────────────
  const minLen = minimumNameLength(h);
  for (const e of intel.etchings) {
    if (e.nameCheck !== "ok") continue; // invalid etchings are ignored by the protocol
    const short = !e.reservedName && e.name.length <= minLen;
    let score = 35;
    if (short) score += 35;
    if (e.terms) score += 10;
    if (e.cenotaph) score -= 15;
    if (!e.reservedName && e.commitmentInput === null) score -= 20;
    const facts: Fact[] = [
      { label: "Rune", value: e.spacedName },
      { label: "Rune ID", value: e.runeId },
      { label: "Block", value: formatInt(h) },
      { label: "Symbol", value: e.symbol ?? "none (defaults to ¤)" },
      { label: "Divisibility", value: String(e.divisibility) },
      { label: "Premine", value: formatRuneAmount(e.premine, e.divisibility) },
    ];
    if (e.terms) {
      if (e.terms.amount) facts.push({ label: "Amount per mint", value: formatRuneAmount(e.terms.amount, e.divisibility) });
      facts.push({ label: "Mint cap", value: e.terms.cap ? formatInt(e.terms.cap) : "none specified" });
      if (e.terms.heightStart || e.terms.heightEnd) facts.push({ label: "Mint height window", value: `${e.terms.heightStart ?? "—"} to ${e.terms.heightEnd ?? "—"}` });
      if (e.terms.offsetStart || e.terms.offsetEnd) facts.push({ label: "Mint offset window", value: `${e.terms.offsetStart ?? "—"} to ${e.terms.offsetEnd ?? "—"} blocks` });
    } else facts.push({ label: "Mint terms", value: "none (closed supply)" });
    if (!e.reservedName) facts.push({ label: "Name length", value: `${e.name.length} letters (minimum at this height: ${minLen})` });
    if (e.cenotaph) facts.push({ label: "Cenotaph", value: "yes — the rune cannot be minted and its premine is burned" });
    out.push({
      type: "RUNE_ETCHING",
      subjectKey: `etching:${e.runeId}`,
      score,
      height: h,
      headline: `Rune etched: ${e.spacedName}`,
      facts,
      interpretation: short ? `The name uses ${e.name.length} letters, the shortest length currently etchable. Short names unlock gradually, so few exist at this length.` : null,
      evidence: [blockEv(intel), { kind: "tx", txid: e.txid, height: h }, { kind: "rune", runeId: e.runeId, name: e.spacedName }],
      data: { runeId: e.runeId, short, open: !!e.terms },
    });
  }
  if (intel.etchings.length >= cfg.etchingClusterMin) {
    out.push({
      type: "ETCHING_CLUSTER",
      subjectKey: `etching-cluster:${h}`,
      score: Math.min(90, 50 + intel.etchings.length),
      height: h,
      headline: `${intel.etchings.length} Runes etched in block ${formatInt(h)}`,
      facts: [
        { label: "Block", value: formatInt(h) },
        { label: "Etchings", value: formatInt(intel.etchings.length) },
        { label: "Runestones", value: formatInt(intel.runestones) },
      ],
      interpretation: null,
      evidence: [blockEv(intel), ...intel.etchings.slice(0, 5).map((e) => ({ kind: "tx" as const, txid: e.txid, height: h }))],
      data: { count: intel.etchings.length },
    });
  }

  // ── Mint surges ──────────────────────────────────────────────────────────
  for (const w of ctx.mintWindows) {
    if (w.windowMints < cfg.mintSurgeMin) continue;
    const ratio = w.baselinePerWindow && w.baselinePerWindow > 0 ? w.windowMints / w.baselinePerWindow : null;
    if (ratio !== null && ratio < cfg.mintSurgeRatio) continue;
    const name = w.meta?.spacedName ?? w.runeId;
    const facts: Fact[] = [
      { label: "Rune", value: name },
      { label: "Rune ID", value: w.runeId },
      { label: `Mints in last ${cfg.mintWindowBlocks} blocks`, value: formatInt(w.windowMints) },
      { label: "Baseline per window", value: w.baselinePerWindow === null ? "no prior activity observed" : w.baselinePerWindow.toFixed(1) },
    ];
    out.push({
      type: "MINT_SURGE",
      subjectKey: `mint-surge:${w.runeId}:${Math.floor(h / cfg.mintWindowBlocks)}`,
      score: Math.min(95, 55 + Math.round(Math.log10(w.windowMints) * 10) + (ratio && ratio > 10 ? 10 : 0)),
      height: h,
      headline: `Mint activity rising for ${name}`,
      facts,
      interpretation: ratio !== null ? `Mint transactions are running at ${ratio.toFixed(1)}× the recent baseline observed by Scribe.` : "Scribe had not observed mints of this rune before this window.",
      evidence: [blockEv(intel), { kind: "rune", runeId: w.runeId, name }],
      data: { runeId: w.runeId, windowMints: w.windowMints, ratio },
    });
  }

  // ── Explicit burns ───────────────────────────────────────────────────────
  const burnsByTx = new Map<string, typeof intel.runeEvents>();
  for (const ev of intel.runeEvents) if (ev.kind === "BURN" && ev.amount && ev.amount !== "0") burnsByTx.set(ev.txid, [...(burnsByTx.get(ev.txid) ?? []), ev]);
  for (const [txid, evs] of burnsByTx) {
    const facts: Fact[] = [{ label: "Transaction", value: txid }, { label: "Block", value: formatInt(h) }];
    for (const ev of evs.slice(0, 4)) {
      const meta = ev.runeId ? ctx.runeMeta(ev.runeId) : null;
      facts.push({ label: `Burned ${meta?.spacedName ?? ev.runeId}`, value: meta ? formatRuneAmount(ev.amount!, meta.divisibility) : `${ev.amount} base units` });
    }
    out.push({
      type: "RUNE_BURN",
      subjectKey: `burn:${txid}`,
      score: 55,
      height: h,
      headline: `Runes burned via OP_RETURN edict`,
      facts,
      interpretation: "Edicts directed to an OP_RETURN output remove the declared amount from circulation, provided the inputs held it.",
      evidence: [blockEv(intel), { kind: "tx", txid, height: h }, ...evs.filter((e) => e.runeId).slice(0, 3).map((e) => ({ kind: "rune" as const, runeId: e.runeId! }))],
      data: { count: evs.length },
    });
  }
  if (intel.cenotaphs >= cfg.cenotaphClusterMin) {
    out.push({
      type: "CENOTAPH_CLUSTER",
      subjectKey: `cenotaphs:${h}`,
      score: 52,
      height: h,
      headline: `${intel.cenotaphs} cenotaphs in block ${formatInt(h)}`,
      facts: [{ label: "Block", value: formatInt(h) }, { label: "Cenotaphs", value: formatInt(intel.cenotaphs) }],
      interpretation: "Malformed runestones burn every rune in their inputs. A cluster usually points to a misconfigured tool.",
      evidence: [blockEv(intel)],
      data: { count: intel.cenotaphs },
    });
  }

  // ── Inscriptions ─────────────────────────────────────────────────────────
  const n = intel.inscriptions.length;
  if (ctx.inscriptionBaseline !== null && n >= cfg.inscriptionSurgeMin && n >= ctx.inscriptionBaseline * cfg.inscriptionSurgeRatio) {
    out.push({
      type: "INSCRIPTION_SURGE",
      subjectKey: `inscription-surge:${h}`,
      score: 60,
      height: h,
      headline: `${formatInt(n)} inscriptions revealed in block ${formatInt(h)}`,
      facts: [
        { label: "Block", value: formatInt(h) },
        { label: "Inscriptions", value: formatInt(n) },
        { label: "Recent average per block", value: ctx.inscriptionBaseline.toFixed(0) },
      ],
      interpretation: `Inscription volume is ${(n / ctx.inscriptionBaseline).toFixed(1)}× the recent average.`,
      evidence: [blockEv(intel)],
      data: { count: n },
    });
  }
  for (const ins of intel.inscriptions) {
    if (ins.contentLength >= cfg.largeInscriptionBytes) {
      out.push({
        type: "LARGE_INSCRIPTION",
        subjectKey: `large-inscription:${ins.id}`,
        score: 52,
        height: h,
        headline: `Large inscription: ${(ins.contentLength / 1024).toFixed(0)} KB of ${ins.contentType ?? "unknown type"}`,
        facts: [
          { label: "Inscription ID", value: ins.id },
          { label: "Content type", value: ins.contentType ?? "not declared" },
          { label: "Size", value: `${formatInt(ins.contentLength)} bytes` },
          { label: "Block", value: formatInt(h) },
        ],
        interpretation: null,
        evidence: [blockEv(intel), { kind: "inscription", id: ins.id }, { kind: "tx", txid: ins.txid, height: h }],
        data: { bytes: ins.contentLength },
      });
    }
    if (ins.protocolOp === "deploy" && ins.protocol && ins.protocolTick) {
      out.push({
        type: "PROTOCOL_DEPLOY",
        subjectKey: `deploy:${ins.protocol}:${ins.protocolTick.toLowerCase()}:${ins.id}`,
        score: 45,
        height: h,
        headline: `${ins.protocol.toUpperCase()} deploy inscription: ${ins.protocolTick}`,
        facts: [
          { label: "Protocol", value: ins.protocol },
          { label: "Ticker", value: ins.protocolTick },
          { label: "Inscription ID", value: ins.id },
        ],
        interpretation: "Scribe reads the deploy text only. Whether the ticker is valid under the protocol's own rules is not checked.",
        evidence: [{ kind: "inscription", id: ins.id }, { kind: "tx", txid: ins.txid, height: h }],
        data: {},
      });
    }
  }

  // ── Large movements ──────────────────────────────────────────────────────
  for (const t of intel.notable) {
    const btc = Number(BigInt(t.totalOutSats)) / 1e8;
    if (t.kind === "LARGE_VALUE" && btc >= cfg.largeTransferBtc) {
      out.push({
        type: "LARGE_TRANSFER",
        subjectKey: `large-transfer:${t.txid}`,
        score: Math.min(95, 55 + Math.round(Math.log10(btc / cfg.largeTransferBtc + 1) * 30)),
        height: h,
        headline: `${formatBtc(t.totalOutSats)} moved in one transaction`,
        facts: [
          { label: "Transaction", value: t.txid },
          { label: "Total output", value: formatBtc(t.totalOutSats) },
          { label: "Inputs / outputs", value: `${t.inputs} / ${t.outputs}` },
          { label: "Largest output", value: `${formatBtc(t.topOutputs[0]?.sats ?? "0")}${t.topOutputs[0]?.address ? ` to ${t.topOutputs[0].address}` : ""}` },
          { label: "Block", value: formatInt(h) },
        ],
        interpretation: "Total output includes any change returned to the sender. The amount that changed hands may be smaller.",
        evidence: [{ kind: "tx", txid: t.txid, height: h }, ...t.topOutputs.slice(0, 2).filter((o) => o.address).map((o) => ({ kind: "address" as const, address: o.address! }))],
        data: { btc },
      });
    } else if (t.kind === "CONSOLIDATION" || t.kind === "FANOUT") {
      out.push({
        type: "CONSOLIDATION",
        subjectKey: `shape:${t.txid}`,
        score: 40,
        height: h,
        headline: t.kind === "CONSOLIDATION" ? `Consolidation of ${formatInt(t.inputs)} inputs` : `Fan-out to ${formatInt(t.outputs)} outputs`,
        facts: [
          { label: "Transaction", value: t.txid },
          { label: "Inputs / outputs", value: `${t.inputs} / ${t.outputs}` },
          { label: "Total output", value: formatBtc(t.totalOutSats) },
        ],
        interpretation: null,
        evidence: [{ kind: "tx", txid: t.txid, height: h }],
        data: {},
      });
    }
  }

  // ── Block-level ──────────────────────────────────────────────────────────
  if (intel.txCount === 1) {
    out.push({
      type: "EMPTY_BLOCK",
      subjectKey: `empty:${h}`,
      score: 55,
      height: h,
      headline: `Block ${formatInt(h)} contains only its coinbase`,
      facts: [{ label: "Block", value: formatInt(h) }, { label: "Transactions", value: "1" }, ...(intel.coinbaseTag ? [{ label: "Coinbase text", value: intel.coinbaseTag }] : [])],
      interpretation: "Empty blocks are usually mined immediately after a previous block, before the miner has a new template.",
      evidence: [blockEv(intel)],
      data: {},
    });
  }
  if (ctx.prevBlock) {
    const gapMin = (intel.time - ctx.prevBlock.time) / 60;
    if (gapMin >= cfg.slowBlockMinutes) {
      out.push({
        type: "SLOW_BLOCK",
        subjectKey: `slow:${h}`,
        score: 50 + Math.min(25, Math.round((gapMin - cfg.slowBlockMinutes) / 6)),
        height: h,
        headline: `${Math.round(gapMin)} minutes between blocks ${formatInt(h - 1)} and ${formatInt(h)}`,
        facts: [
          { label: "Interval (header timestamps)", value: `${Math.round(gapMin)} minutes` },
          { label: "Block", value: formatInt(h) },
        ],
        interpretation: "Header timestamps are set by miners and can drift. Long intervals happen by chance alone.",
        evidence: [blockEv(intel), { kind: "block", height: h - 1 }],
        data: { minutes: gapMin },
      });
    }
    if (h % 2016 === 0 && ctx.prevBlock.bits !== intel.bits) {
      const before = bitsToDifficulty(ctx.prevBlock.bits);
      const after = bitsToDifficulty(intel.bits);
      const pct = ((after - before) / before) * 100;
      out.push({
        type: "DIFFICULTY_ADJUSTMENT",
        subjectKey: `retarget:${h}`,
        score: 75,
        height: h,
        headline: `Difficulty adjusted ${pct >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(2)}%`,
        facts: [
          { label: "Retarget block", value: formatInt(h) },
          { label: "Previous difficulty", value: formatInt(Math.round(before)) },
          { label: "New difficulty", value: formatInt(Math.round(after)) },
          { label: "Change", value: `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%` },
        ],
        interpretation: null,
        evidence: [blockEv(intel)],
        data: { pct },
      });
    }
  }
  return out;
}

/** Mempool fee spike, measured against the trailing median of Scribe's own fee snapshots. */
export function detectFeeSpike(fastest: number, trailingMedian: number | null, now: Date, cfg: DetectorConfig = DEFAULT_DETECTOR_CONFIG): CandidateEvent | null {
  if (trailingMedian === null || trailingMedian <= 0) return null;
  if (fastest < cfg.feeSpikeMinRate || fastest < trailingMedian * cfg.feeSpikeRatio) return null;
  const bucket = Math.floor(now.getTime() / (6 * 3600_000));
  return {
    type: "FEE_SPIKE",
    subjectKey: `fee-spike:${bucket}`,
    score: 62,
    height: null,
    headline: `Next-block fee rate at ${fastest} sat/vB`,
    facts: [
      { label: "Next-block fee estimate", value: `${fastest} sat/vB` },
      { label: "Trailing median (Scribe snapshots)", value: `${trailingMedian.toFixed(1)} sat/vB` },
    ],
    interpretation: `Fee demand is ${(fastest / trailingMedian).toFixed(1)}× its recent median.`,
    evidence: [{ kind: "source", name: "mempool fee estimates" }],
    data: { fastest, trailingMedian },
  };
}
