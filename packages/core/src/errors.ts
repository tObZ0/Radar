export type ProviderErrorCode =
  | "RPC_UNAVAILABLE"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "NOT_A_CONTRACT"
  | "NOT_ERC20"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_ERROR"
  | "UNSUPPORTED";

export class ProviderError extends Error {
  constructor(
    public readonly code: ProviderErrorCode,
    message: string,
    public readonly provider?: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/**
 * Value wrapper that makes "we could not measure this" explicit. UI code must
 * render `available: false` as an unavailable state, never as zero.
 */
export type Measured<T> =
  | { available: true; value: T; source: string }
  | { available: false; reason: string };

export const measured = <T>(value: T, source: string): Measured<T> => ({ available: true, value, source });
export const unavailable = <T = never>(reason: string): Measured<T> => ({ available: false, reason });

export function classifyRpcError(e: unknown): ProviderErrorCode {
  const msg = String((e as Error)?.message ?? e).toLowerCase();
  if (msg.includes("429") || msg.includes("rate limit") || msg.includes("too many")) return "RATE_LIMITED";
  if (msg.includes("timeout") || msg.includes("timed out")) return "TIMEOUT";
  return "RPC_UNAVAILABLE";
}
