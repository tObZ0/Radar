/**
 * Live integration check (opt-in: QSEAL_LIVE=1, app running on :3100).
 * Builds a real unsigned Pump.fun create transaction via /api/launch, appends the Qseal memo,
 * signs with the mint keypair and a throwaway "wallet", and checks the result. Nothing is sent.
 */
import { describe, expect, it } from "vitest";
import { Connection, Keypair, VersionedTransaction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { MEMO_PROGRAM_ID, PUMP_PROGRAM_ID } from "@/lib/config";
import { withSealMemo } from "@/lib/launch";

const live = process.env.QSEAL_LIVE === "1";

describe.skipIf(!live)("live launch transaction", () => {
  it("appends the memo and both signers can sign", async () => {
    const owner = Keypair.generate(), mint = Keypair.generate();
    const res = await fetch("http://localhost:3100/api/launch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ publicKey: owner.publicKey.toBase58(), mint: mint.publicKey.toBase58(), name: "Test", symbol: "TEST", uri: "https://ipfs.io/ipfs/QmTest", devBuySol: 0 }),
    });
    const body = await res.json();
    expect(res.ok, JSON.stringify(body)).toBe(true);
    const base = VersionedTransaction.deserialize(Buffer.from(body.transaction, "base64"));
    const conn = new Connection(process.env.NEXT_PUBLIC_SOLANA_RPC || "https://api.mainnet-beta.solana.com");
    const memo = "qseal:v1:fp=" + "ab".repeat(32);
    const tx = await withSealMemo(conn, base, owner.publicKey, memo);

    const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
    expect(keys).toContain(PUMP_PROGRAM_ID);
    expect(keys).toContain(MEMO_PROGRAM_ID);
    const memoIx = tx.message.compiledInstructions.at(-1)!;
    expect(keys[memoIx.programIdIndex]).toBe(MEMO_PROGRAM_ID);
    expect(Buffer.from(memoIx.data).toString()).toBe(memo);
    expect(tx.message.header.numRequiredSignatures).toBe(2);

    tx.sign([mint, owner]);
    expect(tx.signatures.every((s) => s.some((b) => b !== 0))).toBe(true);
    expect(tx.serialize().length).toBeLessThanOrEqual(1232);
    console.log("lookups:", base.message.addressTableLookups.length, "size:", tx.serialize().length, "bytes");
  }, 30_000);
});
