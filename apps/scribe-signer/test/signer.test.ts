import { describe, expect, it } from "vitest";
import * as bitcoin from "bitcoinjs-lib";
import { parseTx, decipher, signerSignature, verifySignerSignature, analyzeBlock } from "@scribe/core";
import { TreasuryKey } from "../src/wallet";
import { buildTransaction, POSTAGE_GUARD_SATS } from "../src/build";

const fakeTxid = (n: number) => n.toString(16).padStart(64, "0");

describe("transaction builder (regtest key, synthetic UTXOs)", () => {
  for (const type of ["p2tr", "p2wpkh"] as const) {
    it(`builds and signs a ${type} transfer with change, skipping postage-sized UTXOs`, () => {
      const key = TreasuryKey.random(type, "regtest");
      const dest = TreasuryKey.random("p2wpkh", "regtest").address;
      const utxos = [
        { txid: fakeTxid(1), vout: 0, valueSats: 546, confirmed: true }, // inscription postage: must not be spent
        { txid: fakeTxid(2), vout: 1, valueSats: 200_000, confirmed: true },
        { txid: fakeTxid(3), vout: 0, valueSats: 900_000, confirmed: false }, // unconfirmed: skipped
      ];
      const built = buildTransaction(key, utxos, { kind: "transfer", destination: dest, amountSats: 50_000, feeRate: 5 }, true);
      expect(built.inputs.map((i) => i.txid)).toEqual([fakeTxid(2)]);
      const tx = parseTx(built.hex!, "regtest");
      expect(tx.txid).toBe(built.txid);
      expect(tx.outputs[0]!.address).toBe(dest);
      expect(Number(tx.outputs[0]!.value)).toBe(50_000);
      expect(tx.outputs[1]!.address).toBe(key.address);
      expect(Number(tx.outputs[0]!.value + tx.outputs[1]!.value) + built.feeSats).toBe(200_000);
      // fee rate within 10% of target using the real signed size
      expect(built.feeSats / tx.vsize).toBeGreaterThan(4.5);
      expect(built.feeSats / tx.vsize).toBeLessThan(5.6);
      expect(tx.inputs[0]!.witness.length).toBe(type === "p2tr" ? 1 : 2);
    });
  }

  it("refuses when only postage UTXOs exist", () => {
    const key = TreasuryKey.random("p2tr", "regtest");
    expect(() => buildTransaction(key, [{ txid: fakeTxid(1), vout: 0, valueSats: POSTAGE_GUARD_SATS, confirmed: true }], { kind: "transfer", destination: key.address, amountSats: 1000, feeRate: 2 }, false)).toThrow(/insufficient/);
  });

  it("builds a rune burn whose runestone decodes to a BURN edict", () => {
    const key = TreasuryKey.random("p2tr", "regtest");
    const built = buildTransaction(
      key,
      [{ txid: fakeTxid(9), vout: 0, valueSats: 100_000, confirmed: true }],
      { kind: "rune_burn", runeId: "840000:3", amount: 12_345n, runeUtxo: { txid: fakeTxid(8), vout: 1, valueSats: 546 }, feeRate: 3 },
      true,
    );
    const tx = parseTx(built.hex!, "regtest");
    const art = decipher(tx);
    expect(art?.kind).toBe("runestone");
    if (art?.kind !== "runestone") throw new Error();
    expect(art.edicts).toEqual([{ id: { block: 840000n, tx: 3n }, amount: 12_345n, output: 0 }]);
    expect(tx.inputs[0]!.prevTxid).toBe(fakeTxid(8)); // rune UTXO first
    expect(tx.outputs[1]!.address).toBe(key.address); // leftover runes + change back to treasury
    const intel = analyzeBlock({ header: { hash: "", version: 0, prevHash: "", merkleRoot: "", time: 0, bits: 0, nonce: 0 }, txs: [{ ...tx, isCoinbase: false }], size: 0, weight: 0 }, 900_000);
    expect(intel.runeEvents.map((e) => e.kind)).toEqual(["BURN"]);
  });
});

describe("signer request authentication", () => {
  const secret = "x".repeat(40);
  it("accepts a fresh valid signature and rejects tampering, staleness and wrong secrets", () => {
    const ts = String(Date.now());
    const body = JSON.stringify({ proposalId: "p1", actor: "admin" });
    const sig = signerSignature(secret, ts, body);
    expect(verifySignerSignature(secret, ts, sig, body)).toBe(true);
    expect(verifySignerSignature(secret, ts, sig, body.replace("p1", "p2"))).toBe(false);
    expect(verifySignerSignature("y".repeat(40), ts, sig, body)).toBe(false);
    expect(verifySignerSignature(secret, String(Date.now() - 120_000), signerSignature(secret, String(Date.now() - 120_000), body), body)).toBe(false);
    expect(verifySignerSignature(secret, ts, undefined, body)).toBe(false);
  });
});

void bitcoin;
