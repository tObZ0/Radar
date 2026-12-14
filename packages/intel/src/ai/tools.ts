/**
 * Data-retrieval tools for the AI analyst. Every tool is a thin wrapper over
 * an indexed-data query in ../queries; the model never sees anything that did
 * not come out of the platform's own database.
 *
 * Schemas are written for strict tool use: every property is required and
 * optional values are expressed as nullable. Inputs are validated again with
 * zod before execution.
 */
import { z } from "zod";
import { prisma } from "@rune/db";
import * as q from "../queries";
import { RUNE_SORTS } from "../queries";

type DB = typeof prisma;

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
  parse: z.ZodTypeAny;
  run: (input: any, db: DB) => Promise<unknown>;
}

const str = (description: string) => ({ type: "string", description });
const int = (description: string, minimum: number, maximum: number) => ({ type: "integer", description, minimum, maximum });
const nullable = (s: Record<string, unknown>) => ({ anyOf: [s, { type: "null" }] });
const en = (values: readonly string[], description: string) => ({ type: "string", enum: [...values], description });

function def(name: string, description: string, properties: Record<string, unknown>, parse: z.ZodTypeAny, run: ToolDef["run"]): ToolDef {
  return { name, description, input_schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false }, parse, run };
}

const zInt = (min: number, max: number) => z.number().int().min(min).max(max);
const runeRef = str("Rune id (BLOCK:TX, e.g. 840000:3), exact name, or spaced name (e.g. DOG•GO•TO•THE•MOON).");

export const TOOLS: ToolDef[] = [
  def(
    "index_status",
    "Coverage of the platform's Runes index: network, mode (full from the first rune block, or a recent window), first and latest indexed block height and time. Call this first: every other figure is only as complete as this coverage.",
    {},
    z.object({}),
    async (_i, db) => {
      const t = await q.indexTip(db);
      if (!t) return { indexed: false };
      return { indexed: true, network: t.network, mode: t.mode, startHeight: t.startHeight, height: t.height, latestBlockTime: t.time, runeCount: t.runeCount, source: t.source, lastError: t.lastError };
    },
  ),
  def(
    "search",
    "Find runes, wallets or transactions matching free text (rune name fragment, rune id, address or txid).",
    { query: str("Search text.") },
    z.object({ query: z.string().min(1).max(120) }),
    (i, db) => q.search(i.query, db),
  ),
  def(
    "list_runes",
    "Rank runes. Sorts: recent (newest etchings), holders, volume (24h moved), supply, active (24h transactions), trending (24h activity relative to baseline), distributed (most holders per supply). Activity sorts cover the last 24h of indexed blocks.",
    { sort: en(RUNE_SORTS, "Ranking."), limit: int("Rows.", 1, 50) },
    z.object({ sort: z.enum(RUNE_SORTS), limit: zInt(1, 50) }),
    (i, db) => q.listRunes({ sort: i.sort, limit: i.limit, offset: 0 }, db),
  ),
  def(
    "get_rune",
    "Full record for one rune: etching, terms, supply, mints, burns, holders, concentration, market quote if available. Amounts are integers in base units: divide by 10^divisibility for display.",
    { rune: runeRef },
    z.object({ rune: z.string().min(1).max(80) }),
    (i, db) => q.getRune(i.rune, db),
  ),
  def(
    "rune_holders",
    "Top holders of a rune with balances and share of circulating supply.",
    { rune: runeRef, limit: int("Rows.", 1, 100) },
    z.object({ rune: z.string().min(1).max(80), limit: zInt(1, 100) }),
    (i, db) => q.runeHolders(i.rune, i.limit, 0, db),
  ),
  def(
    "rune_activity",
    "Most recent transactions for a rune, newest first, optionally only one kind.",
    { rune: runeRef, kind: nullable(en(["transfer", "mint", "etch", "burn"], "Kind filter.")), limit: int("Rows.", 1, 100) },
    z.object({ rune: z.string().min(1).max(80), kind: z.enum(["transfer", "mint", "etch", "burn"]).nullable(), limit: zInt(1, 100) }),
    (i, db) => q.runeActivity(i.rune, { kind: i.kind ?? undefined, limit: i.limit }, db),
  ),
  def(
    "activity_series",
    "Time series of transactions, mints, and amount moved per hour or day. Omit rune for the whole index.",
    { rune: nullable(runeRef), bucket: en(["hour", "day"], "Bucket size."), points: int("Number of buckets.", 2, 90) },
    z.object({ rune: z.string().min(1).max(80).nullable(), bucket: z.enum(["hour", "day"]), points: zInt(2, 90) }),
    async (i, db) => {
      const runeId = i.rune ? (await q.resolveRune(i.rune, db)).id : undefined;
      return q.activitySeries({ runeId, bucket: i.bucket, points: i.points }, db);
    },
  ),
  def(
    "largest_transfers",
    "Largest rune transfers by share of circulating supply within the last N hours of indexed blocks.",
    { rune: nullable(runeRef), hours: int("Lookback hours.", 1, 720), limit: int("Rows.", 1, 50) },
    z.object({ rune: z.string().min(1).max(80).nullable(), hours: zInt(1, 720), limit: zInt(1, 50) }),
    async (i, db) => {
      const runeId = i.rune ? (await q.resolveRune(i.rune, db)).id : undefined;
      return q.largestTransfers({ runeId, hours: i.hours, limit: i.limit }, db);
    },
  ),
  def(
    "latest_etchings",
    "Most recently etched runes, optionally filtered by name text or open-mint terms.",
    { query: nullable(str("Name filter.")), mintable: nullable({ type: "boolean", description: "Only runes with mint terms." }), limit: int("Rows.", 1, 50) },
    z.object({ query: z.string().max(80).nullable(), mintable: z.boolean().nullable(), limit: zInt(1, 50) }),
    (i, db) => q.latestEtchings({ limit: i.limit, q: i.query ?? undefined, mintable: i.mintable ?? undefined }, db),
  ),
  def(
    "transaction",
    "Rune effects of one transaction: per-rune minted, burned, moved amounts and balance changes per wallet.",
    { txid: str("64-hex transaction id.") },
    z.object({ txid: z.string().regex(/^[0-9a-fA-F]{64}$/) }),
    (i, db) => q.txDetail(i.txid.toLowerCase(), db),
  ),
  def(
    "wallet_profile",
    "Rune positions, flows, timeline, behavioral classification (with criteria and evidence) and measurable performance of one Bitcoin address.",
    { address: str("Bitcoin address.") },
    z.object({ address: z.string().min(14).max(100) }),
    (i, db) => q.walletProfile(i.address, db),
  ),
  def(
    "wallet_activity",
    "A wallet's most recent rune balance changes, optionally for one rune.",
    { address: str("Bitcoin address."), rune: nullable(runeRef), limit: int("Rows.", 1, 100) },
    z.object({ address: z.string().min(14).max(100), rune: z.string().min(1).max(80).nullable(), limit: zInt(1, 100) }),
    async (i, db) => {
      const runeId = i.rune ? (await q.resolveRune(i.rune, db)).id : undefined;
      return q.walletActivity(i.address, { limit: i.limit, runeId }, db);
    },
  ),
  def(
    "net_flows",
    "Wallets with the largest net accumulation (direction in) or distribution (direction out) over the last N hours of indexed blocks, for one rune or all.",
    { rune: nullable(runeRef), hours: int("Lookback hours.", 1, 720), direction: en(["in", "out"], "in = accumulating, out = distributing."), limit: int("Rows.", 1, 50) },
    z.object({ rune: z.string().min(1).max(80).nullable(), hours: zInt(1, 720), direction: z.enum(["in", "out"]), limit: zInt(1, 50) }),
    async (i, db) => {
      const runeId = i.rune ? (await q.resolveRune(i.rune, db)).id : undefined;
      return q.netFlows({ runeId, hours: i.hours, direction: i.direction, limit: i.limit }, db);
    },
  ),
  def(
    "smart_money",
    "Wallets that were early holders of several runes that later gained holders, with the evidence for each.",
    { limit: int("Rows.", 1, 50) },
    z.object({ limit: zInt(1, 50) }),
    (i, db) => q.smartMoney({ limit: i.limit }, db),
  ),
  def(
    "unusual_activity",
    "Runes whose activity in the last N hours departs most from their baseline rate.",
    { hours: int("Recent window hours.", 1, 168), baseline_hours: int("Baseline window hours (before the recent window).", 2, 720), limit: int("Rows.", 1, 50) },
    z.object({ hours: zInt(1, 168), baseline_hours: zInt(2, 720), limit: zInt(1, 50) }),
    (i, db) => q.unusualActivity({ hours: i.hours, baselineHours: i.baseline_hours, minTxs: 5, limit: i.limit }, db),
  ),
  def(
    "distribution_change",
    "How a rune's holder count and concentration (top-10 share, Gini, HHI) changed over the last N hours.",
    { rune: runeRef, hours: int("Lookback hours.", 1, 720) },
    z.object({ rune: z.string().min(1).max(80), hours: zInt(1, 720) }),
    (i, db) => q.distributionChange(i.rune, i.hours, db),
  ),
  def(
    "compare_runes",
    "Side-by-side supply, holders, concentration and activity for two runes.",
    { a: runeRef, b: runeRef },
    z.object({ a: z.string().min(1).max(80), b: z.string().min(1).max(80) }),
    (i, db) => q.compareRunes(i.a, i.b, db),
  ),
  def(
    "overview",
    "Index-wide totals and 24h activity.",
    {},
    z.object({}),
    (_i, db) => q.overview(db),
  ),
];

export const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** JSON with bigint/Decimal/Date made explicit, so the model reads exact values. */
export function toJson(v: unknown): string {
  return JSON.stringify(v, (_k, x) => {
    if (typeof x === "bigint") return x.toString();
    if (x && typeof x === "object" && typeof (x as { toFixed?: unknown }).toFixed === "function" && (x as object).constructor?.name === "Decimal") return (x as { toFixed: () => string }).toFixed();
    if (x instanceof Map) return Object.fromEntries(x);
    return x;
  });
}

export const MAX_RESULT_CHARS = 40_000;

export interface ToolOutcome {
  id: string;
  tool: string;
  input: unknown;
  ok: boolean;
  /** Serialized result as shown to the model (possibly truncated). */
  content: string;
  ms: number;
}

/** Execute one tool call. Errors become structured, model-readable failures, never exceptions. */
export async function executeTool(callId: string, name: string, rawInput: unknown, db: DB): Promise<ToolOutcome> {
  const t0 = Date.now();
  const tool = TOOL_BY_NAME.get(name);
  const fail = (code: string, message: string): ToolOutcome => ({ id: callId, tool: name, input: rawInput, ok: false, content: JSON.stringify({ call: callId, error: code, message }), ms: Date.now() - t0 });
  if (!tool) return fail("UNKNOWN_TOOL", `no tool named ${name}`);
  const parsed = tool.parse.safeParse(rawInput ?? {});
  if (!parsed.success) return fail("INVALID_INPUT", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  try {
    const data = await tool.run(parsed.data, db);
    let body = toJson({ call: callId, data: data ?? null });
    if (body.length > MAX_RESULT_CHARS) body = body.slice(0, MAX_RESULT_CHARS) + `… [truncated: request fewer rows]`;
    return { id: callId, tool: name, input: parsed.data, ok: true, content: body, ms: Date.now() - t0 };
  } catch (e) {
    if (e instanceof q.NotFound) return fail("NOT_FOUND", e.message);
    if (e instanceof q.BadInput) return fail("BAD_INPUT", e.message);
    return fail("QUERY_FAILED", "the query failed; this data is unavailable right now");
  }
}
