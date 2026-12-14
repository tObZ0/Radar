import { secp256k1 } from "@noble/curves/secp256k1";
import { Address, OutScript, SigHash, Transaction, p2pkh } from "@scure/btc-signer";
import { describe, expect, it } from "vitest";
import {
  type BtcApi, type EsploraTx, type Utxo, BtcAlreadyOpenedError, bip21, btcAddress, btcNetwork, buildSweep, formatBtc, isBtcAddress,
  openBtcEnvelope, readBtcEnvelope, toSats, validateBtcAmount,
} from "../src/lib/bitcoin";

const seed = new Uint8Array(32).fill(7);
const txid = (n: number) => n.toString(16).padStart(64, "0");
const utxo = (n: number, value: number, confirmed = true): Utxo => ({ txid: txid(n), vout: n % 3, value, status: { confirmed } });

function fakeApi(state: { utxos: Utxo[]; txs?: EsploraTx[]; broadcastError?: string }) {
  const sent: string[] = [];
  const api: BtcApi = {
    utxos: async () => state.utxos,
    txs: async () => state.txs ?? [],
    feeRate: async () => 3,
    broadcast: async (hex) => { if (state.broadcastError) throw new Error(state.broadcastError); sent.push(hex); return Transaction.fromRaw(Buffer.from(hex, "hex")).id; },
  };
  return { api, sent };
}

describe("bitcoin envelope", () => {
  it("derives a stable native SegWit address per network", () => {
    const main = btcAddress(seed, "mainnet");
    expect(main).toMatch(/^bc1q[a-z0-9]{38}$/);
    expect(btcAddress(seed, "signet")).toMatch(/^tb1q/);
    expect(btcAddress(seed, "mainnet")).toBe(main);
    expect(isBtcAddress(main, "mainnet")).toBe(true);
    expect(isBtcAddress(main, "signet")).toBe(false);
    expect(isBtcAddress("bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297", "mainnet")).toBe(true); // taproot
    expect(isBtcAddress("1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2", "mainnet")).toBe(true); // legacy
    expect(isBtcAddress("nope", "mainnet")).toBe(false);
  });

  it("parses and formats amounts in sats", () => {
    expect(toSats("0.001")).toBe(100_000n);
    expect(toSats("1.23456789")).toBe(123_456_789n);
    expect(toSats("1.234567891")).toBeNull();
    expect(validateBtcAmount("0.00001").ok).toBe(false);
    expect(validateBtcAmount("0.0001")).toEqual({ ok: true, units: 10_000n });
    expect(formatBtc(123_456_789n)).toBe("1.23456789");
    expect(formatBtc(100_000n)).toBe("0.001");
    expect(bip21("bc1qx", 100_000n)).toBe("bitcoin:bc1qx?amount=0.001&label=Sealpay%20envelope");
  });

  it("reads empty, pending, sealed and opened states", async () => {
    const addr = btcAddress(seed, "mainnet");
    expect((await readBtcEnvelope(fakeApi({ utxos: [] }).api, addr)).status).toBe("empty");
    expect(await readBtcEnvelope(fakeApi({ utxos: [utxo(1, 50_000, false)] }).api, addr)).toEqual({ status: "pending", sats: 50_000n });
    const s = await readBtcEnvelope(fakeApi({ utxos: [utxo(1, 50_000), utxo(2, 20_000, false)] }).api, addr);
    expect(s).toMatchObject({ status: "sealed", sats: 50_000n }); // only confirmed coins count
    const spend: EsploraTx = { txid: txid(9), vin: [{ prevout: { scriptpubkey_address: addr } }], vout: [], status: { confirmed: false } };
    expect(await readBtcEnvelope(fakeApi({ utxos: [], txs: [spend] }).api, addr)).toMatchObject({ status: "opened", txid: txid(9) });
  });

  it("sweeps every coin to the recipient with a valid signature, fee from the amount", () => {
    const to = "bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297";
    const utxos = [utxo(1, 60_000), utxo(2, 40_000)];
    const sw = buildSweep(seed, "mainnet", utxos, to, 3);
    expect(sw.value + sw.fee).toBe(100_000n);
    const tx = Transaction.fromRaw(Buffer.from(sw.hex, "hex"));
    expect(tx.inputsLength).toBe(2);
    expect(tx.outputsLength).toBe(1);
    expect(tx.getOutput(0).amount).toBe(sw.value);
    expect(Address(btcNetwork("mainnet")).encode(OutScript.decode(tx.getOutput(0).script!))).toBe(to);
    // The estimate is never below the real size, so the fee rate is at least what was asked.
    expect(Number(sw.fee) / tx.vsize).toBeGreaterThanOrEqual(3);
    // Check each BIP143 signature against the envelope's public key.
    const pub = secp256k1.getPublicKey(seed, true);
    const scriptCode = p2pkh(pub).script;
    utxos.forEach((u, i) => {
      const [sig, wpub] = tx.getInput(i).finalScriptWitness!;
      expect(Buffer.from(wpub).equals(Buffer.from(pub))).toBe(true);
      const hash = tx.preimageWitnessV0(i, scriptCode, SigHash.ALL, BigInt(u.value));
      expect(sig[sig.length - 1]).toBe(SigHash.ALL);
      expect(secp256k1.verify(secp256k1.Signature.fromDER(sig.slice(0, -1)).toCompactRawBytes(), hash, pub)).toBe(true);
    });
  });

  it("opens into any address, refuses unconfirmed and spent envelopes", async () => {
    const to = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";
    const ok = fakeApi({ utxos: [utxo(1, 30_000)] });
    const res = await openBtcEnvelope(ok.api, seed, "mainnet", to);
    expect(res.sats + res.fee).toBe(30_000n);
    expect(ok.sent).toHaveLength(1);
    await expect(openBtcEnvelope(fakeApi({ utxos: [utxo(1, 30_000, false)] }).api, seed, "mainnet", to)).rejects.toThrow(/waiting for Bitcoin/);
    await expect(openBtcEnvelope(fakeApi({ utxos: [utxo(1, 30_000)], broadcastError: "bad-txns-inputs-missingorspent" }).api, seed, "mainnet", to))
      .rejects.toBeInstanceOf(BtcAlreadyOpenedError);
    await expect(openBtcEnvelope(ok.api, seed, "mainnet", btcAddress(seed, "mainnet"))).rejects.toThrow(/own address/);
    await expect(openBtcEnvelope(ok.api, seed, "mainnet", "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx")).rejects.toThrow(/isn't a Bitcoin address/);
  });
});
