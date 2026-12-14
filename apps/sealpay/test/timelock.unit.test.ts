import { describe, expect, it } from "vitest";
import { bls12_381 as bls } from "@noble/curves/bls12-381";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { QUICKNET, TooEarlyError, drandClient, lockUntil, roundForTime, timeForRound, unlock } from "../src/lib/timelock";

// A private stand-in for the drand network: same scheme (BLS on G1, RFC 9380), our own key,
// rounds every 3 s since a genesis 1 000 s ago. Beacons are signed exactly like drand's.
const sk = bls.utils.randomPrivateKey();
const info = { ...QUICKNET, public_key: bytesToHex(bls.getPublicKeyForShortSignatures(sk)), genesis_time: Math.floor(Date.now() / 1000) - 1000, hash: "f".repeat(64) };
const roundMsg = (r: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(r)); return sha256(b); };
const fakeFetch = (async (url: string) => {
  const r = Number(String(url).split("/public/")[1]);
  if (Date.now() < timeForRound(r, info)) return new Response("not yet", { status: 404 });
  const sig = bls.signShortSignature(roundMsg(r), sk) as Uint8Array;
  return Response.json({ round: r, signature: bytesToHex(sig), randomness: bytesToHex(sha256(sig)) });
}) as typeof fetch;
const client = drandClient(info, ["https://relay.test"], fakeFetch);

describe("timed envelopes", () => {
  it("unlocks once the round's beacon exists, and not before", async () => {
    const past = roundForTime(Date.now() - 30_000, info);
    const s = await lockUntil("k:SomeSeedBase58", past, client);
    expect(s.ciphertext).toMatch(/^[A-Za-z0-9_-]+$/); // fits in a URL fragment as-is
    expect(await unlock(s, client)).toBe("k:SomeSeedBase58");

    const future = roundForTime(Date.now() + 3_600_000, info);
    const later = await lockUntil("p:Other", future, client);
    await expect(unlock(later, client)).rejects.toBeInstanceOf(TooEarlyError);
  });

  it("can't be opened with a forged beacon", async () => {
    const r = roundForTime(Date.now() - 30_000, info);
    const s = await lockUntil("k:x", r, client);
    const forger = bls.utils.randomPrivateKey();
    const fsig = bls.signShortSignature(roundMsg(r), forger) as Uint8Array;
    const forged = drandClient(info, ["https://relay.test"], (async () =>
      Response.json({ round: r, signature: bytesToHex(fsig), randomness: bytesToHex(sha256(fsig)) })) as typeof fetch);
    await expect(unlock(s, forged)).rejects.toThrow(/not valid/);
  });

  it("maps times to quicknet rounds", () => {
    const t = Date.UTC(2027, 0, 1);
    const r = roundForTime(t);
    expect(timeForRound(r)).toBeGreaterThanOrEqual(t);
    expect(timeForRound(r) - t).toBeLessThan(3_000 + 1);
  });
});
