/**
 * Reference market data: HyperCore HYPE/USDC spot candles from Hyperliquid's public info API.
 * Fetched server-side (users' IPs are not sent to a third party) and cached. When unreachable, callers get
 * an explicit "unavailable" state and nothing is synthesised.
 */
const INFO_URL = process.env.HYPERLIQUID_INFO_URL ?? "https://api.hyperliquid.xyz/info";

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }
export type RefResult = { available: true; source: string; coin: string; candles: Candle[] } | { available: false; reason: string };

let pairCoin: { coin: string; at: number } | null = null;
const cache = new Map<string, { at: number; value: RefResult }>();

async function post(body: unknown): Promise<unknown> {
  const r = await fetch(INFO_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new Error(`hyperliquid info ${r.status}`);
  return r.json();
}

/** Resolve the HyperCore spot coin id for HYPE/USDC from spotMeta (e.g. "@107"); never hard-coded. */
async function resolveCoin(): Promise<string> {
  if (process.env.REFERENCE_COIN) return process.env.REFERENCE_COIN;
  if (pairCoin && Date.now() - pairCoin.at < 3_600_000) return pairCoin.coin;
  const meta = (await post({ type: "spotMeta" })) as { tokens: { index: number; name: string }[]; universe: { name: string; index: number; tokens: [number, number] }[] };
  const name = new Map(meta.tokens.map((t) => [t.index, t.name]));
  const u = meta.universe.find((x) => name.get(x.tokens[0]) === "HYPE" && name.get(x.tokens[1]) === "USDC");
  if (!u) throw new Error("HYPE/USDC spot pair not found in spotMeta");
  pairCoin = { coin: u.name, at: Date.now() };
  return u.name;
}

const INTERVAL_MS: Record<string, number> = { "1m": 60e3, "5m": 300e3, "15m": 900e3, "1h": 3600e3, "4h": 14400e3, "1d": 86400e3 };

export async function referenceCandles(interval: string): Promise<RefResult> {
  if (!INTERVAL_MS[interval]) return { available: false, reason: "unsupported interval" };
  const hit = cache.get(interval);
  if (hit && Date.now() - hit.at < 15_000) return hit.value;
  let value: RefResult;
  try {
    const coin = await resolveCoin();
    const end = Date.now();
    const raw = (await post({ type: "candleSnapshot", req: { coin, interval, startTime: end - 300 * INTERVAL_MS[interval]!, endTime: end } })) as
      { t: number; o: string; h: string; l: string; c: string; v: string }[];
    value = {
      available: true, source: "Hyperliquid info API (HyperCore spot)", coin,
      candles: raw.map((k) => ({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v })),
    };
  } catch (err) {
    value = { available: false, reason: `reference data unreachable: ${err instanceof Error ? err.message : String(err)}` };
  }
  cache.set(interval, { at: Date.now(), value });
  return value;
}
