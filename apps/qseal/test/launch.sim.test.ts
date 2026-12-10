/**
 * End-to-end launch simulation against a deployed site and Solana mainnet (opt-in: QSEAL_SIM_URL=https://…).
 *
 *   1. uploads a tiny image + metadata through <site>/api/ipfs           (real IPFS upload)
 *   2. builds the Pump.fun create transaction through <site>/api/launch  (runs on the host's servers)
 *   3. appends the Qseal memo exactly as the browser does
 *   4. simulates it on mainnet with sigVerify off, paid by an address that recently used Pump.fun
 *
 * Nothing is signed or sent; no funds move.
 */
import { describe, expect, it } from "vitest";
import { Connection, Keypair, PublicKey, VersionedTransaction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { deflateSync } from "node:zlib";
import { MEMO_PROGRAM_ID, PAIR, PUMP_PROGRAM_ID } from "@/lib/config";
import { sealedDescription, withSealMemo } from "@/lib/launch";
import { memoFor, sealCommitment, sha256Hex } from "@/lib/seal";

const SITE = process.env.QSEAL_SIM_URL;
const RPC = process.env.QSEAL_SIM_RPC || "https://api.mainnet-beta.solana.com";

function png(): Uint8Array {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(32, 0); ihdr.writeUInt32BE(32, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: 32 }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array(32).fill([247, 147, 26]).flat())])));
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

/** An address that just paid for a Pump.fun transaction: system-owned and funded. */
async function findPayer(conn: Connection): Promise<PublicKey> {
  const sigs = await conn.getSignaturesForAddress(new PublicKey(PUMP_PROGRAM_ID), { limit: 25 });
  for (const s of sigs) {
    if (s.err) continue;
    // Raw RPC: mainnet carries transaction versions newer than web3.js 1.x parses.
    const r = await fetch(conn.rpcEndpoint, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [s.signature, { encoding: "json", maxSupportedTransactionVersion: 1 }] }),
    }).then((x) => x.json()).catch(() => null);
    const first = r?.result?.transaction?.message?.accountKeys?.[0];
    if (!first) continue;
    const payer = new PublicKey(first);
    const info = await conn.getAccountInfo(payer);
    if (info && info.owner.toBase58() === "11111111111111111111111111111111" && info.lamports > 0.2e9) return payer;
  }
  throw new Error("No funded payer found");
}

describe.skipIf(!SITE)("live launch simulation", () => {
  it("uploads, builds on the host, seals and executes on mainnet", async () => {
    const conn = new Connection(RPC, "confirmed");
    const owner = await findPayer(conn);
    const mint = Keypair.generate();
    const image = png();

    const { certificate } = sealCommitment({
      v: 1, name: "Qseal Test", symbol: "QTEST", description: "Launch pipeline test. Not a real coin.",
      imageSha256: sha256Hex(image), pair: PAIR.symbol, pairMint: PAIR.mint,
      creator: owner.toBase58(), mint: mint.publicKey.toBase58(), sealedAt: new Date().toISOString(),
    });

    // 1. IPFS via the site
    const fd = new FormData();
    fd.append("file", new Blob([image as Uint8Array<ArrayBuffer>], { type: "image/png" }), "qtest.png");
    fd.append("name", "Qseal Test");
    fd.append("symbol", "QTEST");
    fd.append("description", sealedDescription("Launch pipeline test. Not a real coin.", certificate));
    const up = await fetch(`${SITE}/api/ipfs`, { method: "POST", body: fd });
    const upBody = await up.json();
    console.log("ipfs:", up.status, JSON.stringify(upBody).slice(0, 200));
    expect(up.ok, JSON.stringify(upBody)).toBe(true);

    // 2. build via the site
    const res = await fetch(`${SITE}/api/launch`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ publicKey: owner.toBase58(), mint: mint.publicKey.toBase58(), name: "Qseal Test", symbol: "QTEST", uri: upBody.metadataUri, devBuySol: 0 }),
    });
    const body = await res.json();
    console.log("build:", res.status, body.error ?? `${body.transaction?.length} b64 chars`);
    expect(res.ok, JSON.stringify(body)).toBe(true);

    // 3. seal memo
    const base = VersionedTransaction.deserialize(Buffer.from(body.transaction, "base64"));
    const tx = await withSealMemo(conn, base, owner, memoFor(certificate));
    const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
    expect(keys).toContain(MEMO_PROGRAM_ID);

    // 4. execute on mainnet (simulation)
    const sim = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
    console.log("payer:", owner.toBase58(), "size:", tx.serialize().length, "CU:", sim.value.unitsConsumed);
    console.log("err:", JSON.stringify(sim.value.err));
    console.log((sim.value.logs ?? []).filter((l) => /invoke|success|failed|Error|Memo|Program log: Instruction/.test(l)).slice(-30).join("\n"));
    expect(sim.value.err).toBeNull();
    expect((sim.value.logs ?? []).some((l) => l.includes("qseal:v1"))).toBe(true);
  }, 90_000);
});
