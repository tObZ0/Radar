import { config } from "./config";

export interface RelayerInfo {
  relayer: `0x${string}`;
  chainId: number;
  chainIdMatches: boolean;
  launchpad: string;
  pools: string[];
  balance: string;
  minFee: string;
}
export interface RelayJob {
  id: string;
  kind: "launch" | "early-exit" | "release";
  status: "pending" | "submitted" | "confirmed" | "failed";
  txHash: string | null;
  launchId: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

function base(override?: string) {
  const b = (override || config.relayerUrl).replace(/\/$/, "");
  if (!b) throw new Error("No relayer configured");
  return b;
}

const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));

async function call<T>(path: string, init?: RequestInit, url?: string): Promise<T> {
  // credentials omitted and no referrer: the relayer gets nothing beyond the request itself.
  const r = await fetch(base(url) + path, { ...init, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `Relayer error ${r.status}`);
  return body;
}

export const relayer = {
  info: (url?: string) => call<RelayerInfo>("/v1/info", undefined, url),
  quote: (kind: "launch" | "early-exit" = "launch", url?: string) =>
    call<{ fee: string; gasPrice: string; gas: string }>(`/v1/quote?kind=${kind}`, undefined, url),
  launch: (body: unknown, url?: string) => call<RelayJob>("/v1/launch", { method: "POST", body: json(body), headers: { "content-type": "application/json" } }, url),
  earlyExit: (body: unknown, url?: string) => call<RelayJob>("/v1/early-exit", { method: "POST", body: json(body), headers: { "content-type": "application/json" } }, url),
  release: (launchId: string, url?: string) => call<RelayJob>("/v1/release", { method: "POST", body: json({ launchId }), headers: { "content-type": "application/json" } }, url),
  job: (id: string, url?: string) => call<RelayJob>(`/v1/jobs/${id}`, undefined, url),
};
