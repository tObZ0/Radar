import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  buildFundTransaction, envelopeKeypair, envelopeLink, formatUnits, newEnvelopeSeed, parseEnvelopeHash,
  SOL_CLAIM_RESERVE, solanaPayUrl, toBaseUnits, USDC_SOL_RESERVE, validateAmount,
} from "../src/lib/envelope";

describe("amounts", () => {
  it("parses decimals exactly", () => {
    expect(toBaseUnits("25", 6)).toBe(25_000_000n);
    expect(toBaseUnits("0.1", 9)).toBe(100_000_000n);
    expect(toBaseUnits("1.234567", 6)).toBe(1_234_567n);
    expect(toBaseUnits("1.", 6)).toBe(1_000_000n);
    expect(toBaseUnits("1.2345678", 6)).toBeNull(); // more precision than the asset has
    expect(toBaseUnits("1.2345670", 6)).toBe(1_234_567n); // trailing zero is fine
    expect(toBaseUnits("-1", 6)).toBeNull();
    expect(toBaseUnits("abc", 6)).toBeNull();
  });
  it("formats", () => {
    expect(formatUnits(25_000_000n, 6)).toBe("25");
    expect(formatUnits(1_234_567_000n, 6)).toBe("1,234.567");
    expect(formatUnits(500_000_000n, 9)).toBe("0.5");
  });
  it("enforces minimums", () => {
    expect(validateAmount("SOL", "0.0005").ok).toBe(false);
    expect(validateAmount("SOL", "0.001").ok).toBe(true);
    expect(validateAmount("USDC", "0.001").ok).toBe(false);
    expect(validateAmount("USDC", "5").ok).toBe(true);
  });
});

describe("links", () => {
  it("round-trips and keeps the key in the fragment", () => {
    const seed = newEnvelopeSeed();
    const link = envelopeLink("https://sealpay.fun/", { seed, to: "ada@example.com", from: "Tobi", note: "Dinner's on me" });
    const url = new URL(link);
    expect(url.pathname).toBe("/open");
    expect(url.search).toBe(""); // nothing in the part servers see
    const back = parseEnvelopeHash(url.hash)!;
    expect(Buffer.from(back.seed).equals(Buffer.from(seed))).toBe(true);
    expect(back).toMatchObject({ to: "ada@example.com", from: "Tobi", note: "Dinner's on me" });
    expect(envelopeKeypair(back.seed).publicKey.equals(envelopeKeypair(seed).publicKey)).toBe(true);
  });
  it("rejects bad keys", () => {
    expect(parseEnvelopeHash("#k=nope")).toBeNull();
    expect(parseEnvelopeHash("#to=x")).toBeNull();
  });
});

describe("funding", () => {
  const sender = Keypair.generate().publicKey;
  const envelope = Keypair.generate().publicKey;
  const mint = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  it("SOL: one transfer including the claim reserve", () => {
    const tx = buildFundTransaction({ sender, envelope, asset: "SOL", units: 500_000_000n, usdcMint: mint });
    const transfer = tx.instructions.at(-1)!;
    expect(transfer.data.readBigUInt64LE(4)).toBe(500_000_000n + BigInt(SOL_CLAIM_RESERVE));
  });
  it("USDC: token account, token transfer and SOL reserve", () => {
    const tx = buildFundTransaction({ sender, envelope, asset: "USDC", units: 25_000_000n, usdcMint: mint });
    expect(tx.instructions).toHaveLength(4);
    expect(tx.instructions.at(-1)!.data.readBigUInt64LE(4)).toBe(BigInt(USDC_SOL_RESERVE));
  });
  it("Solana Pay URL", () => {
    const u = solanaPayUrl(envelope, 1_000_000_000n);
    expect(u.startsWith(`solana:${envelope.toBase58()}?amount=1.00002`)).toBe(true);
  });
});
