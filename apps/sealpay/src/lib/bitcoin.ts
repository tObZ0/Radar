/**
 * Sealpay envelopes on Bitcoin.
 *
 * The envelope is a one-time native SegWit (P2WPKH) address whose private key is the
 * 32-byte seed in the link. The sender pays it from any Bitcoin wallet (QR or address).
 * Opening signs, with the envelope's key, a transaction that sends everything to the
 * recipient's address; the network fee comes out of the amount, so the recipient needs
 * nothing. An envelope opens only once its funding has a confirmation, so a sender
 * cannot pull an unconfirmed payment back after sharing the link.
 * Chain data comes from an Esplora API (mempool.space by default).
 */
import { Address, NETWORK, OutScript, TEST_NETWORK, Transaction, getAddress } from "@scure/btc-signer";

export type BtcNet = "mainnet" | "testnet" | "signet";
export const BTC_DECIMALS = 8;
/** Below this, the sweep fee would eat too much of the envelope. */
export const BTC_MIN_SATS = 10_000n;
const DUST = 546n;

export const btcNetwork = (net: BtcNet) => (net === "mainnet" ? NETWORK : TEST_NETWORK);

export function btcAddress(seed: Uint8Array, net: BtcNet): string {
  const a = getAddress("wpkh", seed, btcNetwork(net));
  if (!a) throw new Error("Couldn't derive the envelope address.");
  return a;
}

export function isBtcAddress(a: string, net: BtcNet): boolean {
  try { Address(btcNetwork(net)).decode(a.trim()); return true; } catch { return false; }
}

export function toSats(amount: string): bigint | null {
  const m = /^\s*(\d+)(?:\.(\d+))?\s*$/.exec(amount);
  if (!m || (m[2]?.length ?? 0) > BTC_DECIMALS) return null;
  return BigInt(m[1]) * 100_000_000n + BigInt((m[2] ?? "").padEnd(BTC_DECIMALS, "0") || "0");
}

export function validateBtcAmount(amount: string): { ok: true; units: bigint } | { ok: false; error: string } {
  const units = toSats(amount);
  if (units === null) return { ok: false, error: "Enter an amount like 0.001" };
  if (units < BTC_MIN_SATS) return { ok: false, error: `The smallest envelope is ${formatBtc(BTC_MIN_SATS)} BTC` };
  return { ok: true, units };
}

export function formatBtc(sats: bigint, maxFrac = 8): string {
  const w = sats / 100_000_000n;
  const f = (sats % 100_000_000n).toString().padStart(8, "0").slice(0, maxFrac).replace(/0+$/, "");
  return `${w.toLocaleString("en-US")}${f ? "." + f : ""}`;
}

/** BIP21 payment link, understood by Bitcoin wallets and their QR scanners. */
export const bip21 = (address: string, sats: bigint) => `bitcoin:${address}?amount=${formatBtc(sats)}&label=Sealpay%20envelope`;

// ---------- chain data (Esplora) ----------

export type Utxo = { txid: string; vout: number; value: number; status: { confirmed: boolean; block_time?: number } };
export type EsploraTx = {
  txid: string;
  vin: { prevout?: { scriptpubkey_address?: string } | null }[];
  vout: { scriptpubkey_address?: string; value: number }[];
  status: { confirmed: boolean; block_time?: number };
};
export interface BtcApi {
  utxos(address: string): Promise<Utxo[]>;
  txs(address: string): Promise<EsploraTx[]>;
  /** sat/vB for confirmation within about half an hour. */
  feeRate(): Promise<number>;
  broadcast(hex: string): Promise<string>;
}

export function esploraApi(base: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): BtcApi {
  const get = async (p: string) => {
    const r = await fetchImpl(base + p);
    if (!r.ok) throw new Error(`Bitcoin API ${r.status}`);
    return r.json();
  };
  return {
    utxos: (a) => get(`/address/${a}/utxo`),
    txs: (a) => get(`/address/${a}/txs`),
    async feeRate() {
      try { const f = await get("/v1/fees/recommended"); return Math.max(2, Number(f.halfHourFee) || 2); } catch { return 5; }
    },
    async broadcast(hex) {
      const r = await fetchImpl(base + "/tx", { method: "POST", body: hex });
      const t = await r.text();
      if (!r.ok) throw new Error(t || `Bitcoin API ${r.status}`);
      return t.trim();
    },
  };
}

export type BtcState =
  | { status: "empty" }
  | { status: "pending"; sats: bigint } // paid, waiting for its first confirmation
  | { status: "sealed"; sats: bigint; utxos: Utxo[] }
  | { status: "opened"; txid?: string; at?: number };

export async function readBtcEnvelope(api: BtcApi, address: string): Promise<BtcState> {
  const [utxos, txs] = await Promise.all([api.utxos(address), api.txs(address)]);
  const spend = txs.find((t) => t.vin.some((i) => i.prevout?.scriptpubkey_address === address));
  const confirmed = utxos.filter((u) => u.status.confirmed);
  // Confirmed coins still here can always be swept (even if an earlier batch was).
  if (confirmed.length) return { status: "sealed", sats: confirmed.reduce((a, u) => a + BigInt(u.value), 0n), utxos: confirmed };
  if (spend) return { status: "opened", txid: spend.txid, at: spend.status.block_time };
  if (utxos.length) return { status: "pending", sats: utxos.reduce((a, u) => a + BigInt(u.value), 0n) };
  return { status: "empty" };
}

/** A transaction moving every coin in `utxos` to `to`, signed with the envelope key. */
export function buildSweep(seed: Uint8Array, net: BtcNet, utxos: Utxo[], to: string, feeRate: number) {
  const network = btcNetwork(net);
  const script = OutScript.encode(Address(network).decode(btcAddress(seed, net)));
  const total = utxos.reduce((a, u) => a + BigInt(u.value), 0n);
  // P2WPKH inputs are 68 vB; 43 vB covers any output type (Taproot is the largest common one).
  const vsize = 11 + 68 * utxos.length + 43;
  const fee = BigInt(Math.ceil(vsize * feeRate));
  const value = total - fee;
  if (value < DUST) throw new Error("This envelope doesn't hold enough to cover the network fee.");
  const tx = new Transaction();
  for (const u of utxos) tx.addInput({ txid: u.txid, index: u.vout, witnessUtxo: { script, amount: BigInt(u.value) } });
  tx.addOutputAddress(to.trim(), value, network);
  tx.sign(seed);
  tx.finalize();
  return { hex: tx.hex, txid: tx.id, fee, value };
}

export class BtcAlreadyOpenedError extends Error {}

export async function openBtcEnvelope(api: BtcApi, seed: Uint8Array, net: BtcNet, to: string) {
  if (!isBtcAddress(to, net)) throw new Error("That isn't a Bitcoin address.");
  const own = btcAddress(seed, net);
  if (to.trim() === own) throw new Error("That's the envelope's own address. Use your wallet address.");
  const st = await readBtcEnvelope(api, own);
  if (st.status === "opened") throw new BtcAlreadyOpenedError("This envelope has already been opened.");
  if (st.status === "pending") throw new Error("This envelope is still waiting for Bitcoin to confirm it. Try again in a few minutes.");
  if (st.status !== "sealed") throw new Error("This envelope is empty.");
  const sweep = buildSweep(seed, net, st.utxos, to, await api.feeRate());
  try {
    const txid = await api.broadcast(sweep.hex);
    return { txid: txid || sweep.txid, sats: sweep.value, fee: sweep.fee };
  } catch (e) {
    // Someone else's sweep got there first and spent these coins.
    if (/missing|spent|conflict|already in block chain|txn-already/i.test(String((e as Error)?.message))) {
      throw new BtcAlreadyOpenedError("This envelope has already been opened.");
    }
    throw e;
  }
}
