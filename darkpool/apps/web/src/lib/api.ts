import { env } from "./env";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const apiConfigured = () => env.apiUrl.length > 0;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  if (!apiConfigured()) throw new ApiError(0, "DARKPOOL services are not online yet");
  let r: Response;
  try {
    r = await fetch(`${env.apiUrl}${path}`, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) }, referrerPolicy: "no-referrer" });
  } catch {
    throw new ApiError(0, "DARKPOOL services are unreachable");
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (body as { error?: string }).error ?? `HTTP ${r.status}`);
  return body as T;
}

export const api = {
  get: <T>(p: string) => req<T>(p),
  post: <T>(p: string, b: unknown) => req<T>(p, { method: "POST", body: JSON.stringify(b) }),
  put: <T>(p: string, b: unknown) => req<T>(p, { method: "PUT", body: JSON.stringify(b) }),
};

export interface ApiConfig {
  chainId: number;
  network: string;
  mockTokens: boolean;
  batchIntervalMs: number;
  matcher: { available: boolean; signer?: string; mode?: string; reason?: string };
}

export interface StatsResponse {
  source: string;
  chainId: number;
  indexedThroughBlock: string | null;
  totals: { batches: number; fills: number; base_volume: string; quote_volume: string; otcSettlements: number };
  daily: { day: string; batches: number; base_volume: string; quote_volume: string }[];
  vaultNetFlows: { token: string; net: string; events: number }[];
}

export interface TradeRow {
  batch_id: string;
  price_x18: string;
  base_volume: string;
  fills: number;
  tx_hash: string;
  block_number: string;
  ts: string;
}

export type RefCandles =
  | { available: true; source: string; coin: string; candles: { t: number; o: number; h: number; l: number; c: number; v: number }[] }
  | { available: false; reason: string };
