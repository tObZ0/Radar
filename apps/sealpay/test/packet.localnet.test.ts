/**
 * Red packets end-to-end against a local validator: real transactions.
 * Run: solana-test-validator --reset, then pnpm test:localnet
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction } from "@solana/web3.js";
import { createMint, getAccount, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { newEnvelopeSeed } from "../src/lib/envelope";
import { buildPacketFundTransactions, claimShare, readPacket, shareKeypairs, splitAmounts, takeBackPacket } from "../src/lib/packet";

const conn = new Connection(process.env.LOCALNET_RPC ?? "http://127.0.0.1:8899", "confirmed");
const sender = Keypair.generate();
let mint: PublicKey;

async function airdrop(to: PublicKey, sol: number) {
  const sig = await conn.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  const bh = await conn.getLatestBlockhash();
  await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
}

async function seal(asset: "SOL" | "USDC", total: bigint, n: number, min: bigint) {
  const kps = await shareKeypairs(newEnvelopeSeed(), n);
  const amounts = splitAmounts(total, n, "random", min);
  const txs = buildPacketFundTransactions({ sender: sender.publicKey, shares: kps.map((k) => k.publicKey), amounts, asset, usdcMint: mint });
  for (const tx of txs) await sendAndConfirmTransaction(conn, tx, [sender], { commitment: "confirmed" });
  return { kps, amounts, txs };
}

beforeAll(async () => {
  await airdrop(sender.publicKey, 50);
  mint = await createMint(conn, sender, sender.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(conn, sender, mint, sender.publicKey);
  await mintTo(conn, sender, mint, ata.address, sender, 10_000_000_000n);
});

describe("SOL red packet", () => {
  it("splits among different wallets, refuses a second claim, and gives back the rest", async () => {
    const { kps, amounts } = await seal("SOL", 1_000_000_000n, 5, 1_000_000n);
    const pubs = kps.map((k) => k.publicKey);
    let st = await readPacket(conn, pubs, mint);
    expect(st).toMatchObject({ asset: "SOL", sealed: 5, opened: 0, remaining: 1_000_000_000n });

    const people = [Keypair.generate().publicKey, Keypair.generate().publicKey, Keypair.generate().publicKey];
    for (const p of people) {
      const res = await claimShare(conn, kps, st, p, mint);
      expect(amounts).toContain(res.units);
      expect(await conn.getBalance(p)).toBeGreaterThanOrEqual(Number(res.units));
      st = await readPacket(conn, pubs, mint, st);
    }
    expect(st).toMatchObject({ sealed: 2, opened: 3 });
    // Who got what is read back from the chain, matching the sealed amounts.
    for (const s of st.shares.filter((x) => x.status === "opened")) {
      expect(people.map(String)).toContain(s.recipient);
      expect(s.units).toBe(amounts[s.index]);
    }
    await expect(claimShare(conn, kps, st, people[0], mint)).rejects.toThrow(/already got a share/);

    const back = await takeBackPacket(conn, kps, st, sender.publicKey, mint);
    expect(back).toHaveLength(2);
    st = await readPacket(conn, pubs, mint, st);
    expect(st).toMatchObject({ sealed: 0, opened: 5, remaining: 0n });
    await expect(claimShare(conn, kps, st, Keypair.generate().publicKey, mint)).rejects.toThrow(/Every share has been taken/);
  });

  it("survives two people grabbing at once", async () => {
    const { kps } = await seal("SOL", 20_000_000n, 2, 1_000_000n);
    const pubs = kps.map((k) => k.publicKey);
    const st = await readPacket(conn, pubs, mint);
    const [a, b] = [Keypair.generate().publicKey, Keypair.generate().publicKey];
    const results = await Promise.allSettled([claimShare(conn, kps, st, a, mint), claimShare(conn, kps, st, b, mint)]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect((await readPacket(conn, pubs, mint)).opened).toBe(2);
  });
});

describe("USDC red packet", () => {
  it("funds 12 shares across several transactions and opens into wallets with no SOL", async () => {
    const { kps, amounts, txs } = await seal("USDC", 120_000_000n, 12, 10_000n);
    expect(txs.length).toBeGreaterThan(1);
    const pubs = kps.map((k) => k.publicKey);
    let st = await readPacket(conn, pubs, mint);
    expect(st).toMatchObject({ asset: "USDC", sealed: 12, remaining: 120_000_000n });

    const p = Keypair.generate().publicKey;
    const res = await claimShare(conn, kps, st, p, mint);
    expect((await getAccount(conn, getAssociatedTokenAddressSync(mint, p))).amount).toBe(res.units);
    st = await readPacket(conn, pubs, mint, st);
    const mine = st.shares.find((s) => s.recipient === p.toBase58())!;
    expect(mine.units).toBe(amounts[mine.index]);
    expect(st.remaining).toBe(120_000_000n - res.units);
  });
});
