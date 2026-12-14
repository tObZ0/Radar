/**
 * End-to-end against a local validator: real transactions, real token program.
 * Run: solana-test-validator --reset, then pnpm test:localnet
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction } from "@solana/web3.js";
import { createMint, getAccount, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { buildFundTransaction, envelopeKeypair, newEnvelopeSeed, openEnvelope, readEnvelope } from "../src/lib/envelope";

const conn = new Connection(process.env.LOCALNET_RPC ?? "http://127.0.0.1:8899", "confirmed");
const sender = Keypair.generate();
let mint: PublicKey;

async function airdrop(to: PublicKey, sol: number) {
  const sig = await conn.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  const bh = await conn.getLatestBlockhash();
  await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
}

async function fund(asset: "SOL" | "USDC", units: bigint) {
  const env = envelopeKeypair(newEnvelopeSeed());
  const tx = buildFundTransaction({ sender: sender.publicKey, envelope: env.publicKey, asset, units, usdcMint: mint });
  await sendAndConfirmTransaction(conn, tx, [sender], { commitment: "confirmed" });
  return env;
}

beforeAll(async () => {
  await airdrop(sender.publicKey, 20);
  mint = await createMint(conn, sender, sender.publicKey, null, 6); // stands in for USDC (6 decimals)
  const ata = await getOrCreateAssociatedTokenAccount(conn, sender, mint, sender.publicKey);
  await mintTo(conn, sender, mint, ata.address, sender, 1_000_000_000n);
});

describe("SOL envelope", () => {
  it("funds, reads sealed, opens into a brand-new wallet, then reads opened", async () => {
    const env = await fund("SOL", 500_000_000n);
    const st = await readEnvelope(conn, env.publicKey, mint);
    expect(st).toMatchObject({ status: "sealed", asset: "SOL", units: 500_000_000n });

    const recipient = Keypair.generate().publicKey; // has never held anything
    const res = await openEnvelope(conn, env, recipient, mint);
    expect(res.asset).toBe("SOL");
    expect(await conn.getBalance(recipient)).toBeGreaterThanOrEqual(500_000_000);
    expect(await conn.getBalance(env.publicKey)).toBe(0);
    expect((await readEnvelope(conn, env.publicKey, mint)).status).toBe("opened");
    await expect(openEnvelope(conn, env, recipient, mint)).rejects.toThrow(/already been opened/);
  });

  it("can be taken back by the sender", async () => {
    const env = await fund("SOL", 100_000_000n);
    const before = await conn.getBalance(sender.publicKey);
    await openEnvelope(conn, env, sender.publicKey, mint);
    expect(await conn.getBalance(sender.publicKey)).toBeGreaterThanOrEqual(before + 100_000_000);
  });

  it("reads an unfunded envelope as empty", async () => {
    expect((await readEnvelope(conn, Keypair.generate().publicKey, mint)).status).toBe("empty");
  });
});

describe("USDC envelope", () => {
  it("opens into a wallet with no SOL and no token account", async () => {
    const env = await fund("USDC", 25_000_000n);
    expect(await readEnvelope(conn, env.publicKey, mint)).toMatchObject({ status: "sealed", asset: "USDC", units: 25_000_000n });

    const recipient = Keypair.generate().publicKey;
    await openEnvelope(conn, env, recipient, mint);
    const acct = await getAccount(conn, getAssociatedTokenAddressSync(mint, recipient));
    expect(acct.amount).toBe(25_000_000n);
    expect(await conn.getBalance(recipient)).toBeGreaterThan(0); // leftover network deposit goes to them
    expect(await conn.getBalance(env.publicKey)).toBe(0);
    expect((await readEnvelope(conn, env.publicKey, mint)).status).toBe("opened");
  });

  it("opens into a wallet that already has a token account", async () => {
    const env = await fund("USDC", 3_500_000n);
    const before = (await getAccount(conn, getAssociatedTokenAddressSync(mint, sender.publicKey))).amount;
    await openEnvelope(conn, env, sender.publicKey, mint);
    const after = (await getAccount(conn, getAssociatedTokenAddressSync(mint, sender.publicKey))).amount;
    expect(after - before).toBe(3_500_000n);
    expect(await conn.getBalance(env.publicKey)).toBe(0);
  });
});
