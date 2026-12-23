/**
 * Minimal client for a Zcash wallet's JSON-RPC (zcashd or Zallet), used by the payout desk to send shielded ZEC.
 * Every payment goes out with `z_sendmany` and the "FullPrivacy" policy, so the wallet refuses any transaction that
 * would reveal a sender, a recipient or an amount on the Zcash ledger. The wallet's credentials stay in the desk's
 * environment; Stockpot never asks a holder for any key.
 */
import { ZAT_PER_ZEC } from "@stockpot/abi/shielded";

export interface ShieldedPayment {
  address: string;
  zat: bigint;
  memo?: string;
}

export interface ZcashWallet {
  /** Sends one fully shielded transaction and returns its txid. */
  sendShielded(from: string, payments: readonly ShieldedPayment[]): Promise<string>;
  /** Lists the receiver types inside a Unified Address (e.g. ["orchard", "sapling", "p2pkh"]). */
  unifiedReceivers(address: string): Promise<string[]>;
}

export function zatToZecString(zat: bigint): string {
  return `${zat / ZAT_PER_ZEC}.${(zat % ZAT_PER_ZEC).toString().padStart(8, "0")}`;
}

const memoHex = (text: string) => Buffer.from(text, "utf8").toString("hex");

export class ZcashRpc implements ZcashWallet {
  constructor(
    private readonly url: string,
    private readonly auth?: { user: string; password: string },
    private readonly pollMs = 2_000,
    private readonly timeoutMs = 10 * 60_000,
  ) {}

  async call<T>(method: string, params: unknown[]): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.auth) headers.authorization = `Basic ${Buffer.from(`${this.auth.user}:${this.auth.password}`).toString("base64")}`;
    const res = await fetch(this.url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "1.0", id: "stockpot", method, params }) });
    const body = (await res.json()) as { result?: T; error?: { message: string } | null };
    if (body.error) throw new Error(`${method}: ${body.error.message}`);
    return body.result as T;
  }

  async unifiedReceivers(address: string): Promise<string[]> {
    const r = await this.call<Record<string, string>>("z_listunifiedreceivers", [address]);
    return Object.keys(r);
  }

  async sendShielded(from: string, payments: readonly ShieldedPayment[]): Promise<string> {
    const amounts = payments.map((p) => ({ address: p.address, amount: Number(zatToZecString(p.zat)), ...(p.memo ? { memo: memoHex(p.memo) } : {}) }));
    // minconf 1, default ZIP-317 fee, and a fully shielded privacy policy
    const opid = await this.call<string>("z_sendmany", [from, amounts, 1, null, "FullPrivacy"]);
    const deadline = Date.now() + this.timeoutMs;
    while (Date.now() < deadline) {
      const [op] = await this.call<Array<{ status: string; result?: { txid: string }; error?: { message: string } }>>("z_getoperationresult", [[opid]]);
      if (op?.status === "success" && op.result) return op.result.txid;
      if (op?.status === "failed") throw new Error(`z_sendmany failed: ${op.error?.message ?? "unknown"}`);
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
    throw new Error(`z_sendmany ${opid} did not finish in time`);
  }
}

/** True when a Unified Address carries a shielded receiver the desk can pay privately. */
export function hasShieldedReceiver(receivers: readonly string[]): boolean {
  return receivers.includes("orchard") || receivers.includes("sapling");
}
