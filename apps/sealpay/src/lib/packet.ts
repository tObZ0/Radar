/**
 * Group envelopes: one link, shared by a group, split among the first people to open it.
 *
 * A packet is N ordinary envelopes whose seeds are all derived from one master seed
 * (sha256 of a label, the master seed and the share number). The link carries only the
 * master seed and N. Each share is funded with its own amount at sealing time, so a
 * claim is a normal envelope opening of one share: no server, no program, and the
 * amounts can't be changed after sealing.
 *
 * Like a single envelope, the link is the money: anyone holding it can open every
 * share. "One share per wallet" is checked against the chain before each claim, but a
 * determined person with several wallets can still take more than one, so packets are
 * for groups you trust, exactly like handing out cash in a room.
 */
import { type Connection, type Keypair, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { AccountLayout, getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  type Asset, SOL_CLAIM_RESERVE, USDC_SOL_RESERVE, decimalsOf, envelopeKeypair, fundInstructions, minOf, openEnvelope,
  priorityFeeInstruction, seedFromString, seedToString, toBaseUnits,
} from "./envelope";

export const MIN_SHARES = 2;
export const MAX_SHARES = 20;
export type Split = "random" | "equal";

const LABEL = new TextEncoder().encode("sealpay/packet/v1");

// ---------- keys & links ----------

/** The seed of share `i`: sha256(label ‖ master ‖ i). */
export async function shareSeed(master: Uint8Array, i: number): Promise<Uint8Array> {
  const buf = new Uint8Array(LABEL.length + 32 + 1);
  buf.set(LABEL, 0);
  buf.set(master, LABEL.length);
  buf[LABEL.length + 32] = i;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
}

export async function shareKeypairs(master: Uint8Array, n: number): Promise<Keypair[]> {
  const seeds = await Promise.all(Array.from({ length: n }, (_, i) => shareSeed(master, i)));
  return seeds.map(envelopeKeypair);
}

export type PacketLink = { master: Uint8Array; n: number; from?: string; note?: string };

export function packetLink(origin: string, d: PacketLink): string {
  const p = new URLSearchParams();
  p.set("p", seedToString(d.master));
  p.set("n", String(d.n));
  if (d.from) p.set("from", d.from);
  if (d.note) p.set("note", d.note);
  return `${origin.replace(/\/$/, "")}/open#${p.toString()}`;
}

export function parsePacketHash(hash: string): PacketLink | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const master = seedFromString(p.get("p") ?? "");
  const n = Number(p.get("n"));
  if (!master || !Number.isInteger(n) || n < MIN_SHARES || n > MAX_SHARES) return null;
  const clip = (v: string | null, k: number) => (v ? v.slice(0, k) : undefined);
  return { master, n, from: clip(p.get("from"), 60), note: clip(p.get("note"), 140) };
}

// ---------- splitting ----------

function randomUnit(): number {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return (b[0] + 1) / 2 ** 32; // (0, 1]
}

/**
 * Splits `total` base units into `n` shares of at least `min` each.
 * "random" draws the split uniformly from all possible splits (a flat Dirichlet), so
 * some people get a lot and some a little; "equal" gives everyone the same.
 */
export function splitAmounts(total: bigint, n: number, split: Split, min: bigint, rand: () => number = randomUnit): bigint[] {
  if (n < 1) throw new Error("A packet needs at least one share.");
  if (total < min * BigInt(n)) throw new Error("Not enough for everyone to get the minimum.");
  if (split === "equal") {
    const base = total / BigInt(n);
    const extra = Number(total % BigInt(n));
    return Array.from({ length: n }, (_, i) => base + (i < extra ? 1n : 0n));
  }
  const spare = total - min * BigInt(n);
  const weights = Array.from({ length: n }, () => -Math.log(rand()));
  const sum = weights.reduce((a, b) => a + b, 0);
  const SCALE = 1_000_000_000n;
  const shares = weights.map((w) => min + (spare * BigInt(Math.floor((w / sum) * Number(SCALE)))) / SCALE);
  let left = total - shares.reduce((a, b) => a + b, 0n);
  // Rounding leftovers go to random shares, one unit at a time (at most n * a few units).
  for (let i = 0; left > 0n; i++) {
    const k = Math.min(n - 1, Math.floor(rand() * n));
    const add = left < BigInt(n) ? 1n : left / BigInt(n);
    shares[k] += add;
    left -= add;
  }
  return shares;
}

export function validatePacket(asset: Asset, amount: string, n: number): { ok: true; units: bigint } | { ok: false; error: string } {
  if (!Number.isInteger(n) || n < MIN_SHARES || n > MAX_SHARES) return { ok: false, error: `Between ${MIN_SHARES} and ${MAX_SHARES} people` };
  const units = toBaseUnits(amount, decimalsOf(asset));
  if (units === null) return { ok: false, error: "Enter an amount like 25 or 0.5" };
  const min = toBaseUnits(String(minOf(asset)), decimalsOf(asset))!;
  if (units < min * BigInt(n)) {
    return { ok: false, error: `For ${n} people, send at least ${(minOf(asset) * n).toFixed(asset === "SOL" ? 3 : 2)} ${asset} (${minOf(asset)} each)` };
  }
  return { ok: true, units };
}

/** The extra SOL a packet carries so every share can be opened without the recipient paying fees. */
export const packetReserveLamports = (asset: Asset, n: number) => (asset === "SOL" ? SOL_CLAIM_RESERVE : USDC_SOL_RESERVE) * n;

// ---------- funding (sender's wallet signs) ----------

const MAX_TX_BYTES = 1232;
const DUMMY_BLOCKHASH = "11111111111111111111111111111111";

function txSize(ixs: TransactionInstruction[], feePayer: PublicKey): number {
  const tx = new Transaction({ feePayer, blockhash: DUMMY_BLOCKHASH, lastValidBlockHeight: 0 }).add(...ixs);
  const msg = tx.compileMessage();
  return msg.serialize().length + 1 + 64 * msg.header.numRequiredSignatures;
}

/**
 * Builds as few funding transactions as fit Solana's size limit (a big USDC packet
 * needs two or three). The wallet signs them all at once where it can.
 */
export function buildPacketFundTransactions(opts: {
  sender: PublicKey;
  shares: PublicKey[];
  amounts: bigint[];
  asset: Asset;
  usdcMint: PublicKey;
}): Transaction[] {
  const { sender, shares, amounts, asset, usdcMint } = opts;
  const groups: TransactionInstruction[][] = [];
  let cur: TransactionInstruction[] = [priorityFeeInstruction()];
  shares.forEach((share, i) => {
    const ixs = fundInstructions(sender, share, asset, amounts[i], usdcMint);
    if (cur.length > 1 && txSize([...cur, ...ixs], sender) > MAX_TX_BYTES) {
      groups.push(cur);
      cur = [priorityFeeInstruction()];
    }
    cur.push(...ixs);
  });
  groups.push(cur);
  return groups.map((ixs) => {
    const tx = new Transaction().add(...ixs);
    tx.feePayer = sender;
    return tx;
  });
}

// ---------- reading state from the chain ----------

export type ShareState = {
  index: number;
  address: string;
  status: "empty" | "sealed" | "opened";
  /** Sealed: what's inside. Opened: what the recipient got (when it could be read). */
  units?: bigint;
  lamports?: number;
  signature?: string;
  at?: number | null;
  recipient?: string;
};

export type PacketState = {
  asset: Asset | null;
  shares: ShareState[];
  sealed: number;
  opened: number;
  /** Base units still inside, across the sealed shares. */
  remaining: bigint;
};

async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/**
 * Reads every share in a few RPC calls. Opened shares never change, so pass the previous
 * state to skip re-reading them when polling.
 */
export async function readPacket(conn: Connection, shares: PublicKey[], usdcMint: PublicKey, prev?: PacketState | null): Promise<PacketState> {
  const atas = shares.map((s) => getAssociatedTokenAddressSync(usdcMint, s, true));
  const infos = await conn.getMultipleAccountsInfo([...shares, ...atas], "confirmed");
  let asset: Asset | null = prev?.asset ?? null;

  const states: ShareState[] = shares.map((s, i) => {
    const known = prev?.shares[i];
    if (known?.status === "opened" && known.address === s.toBase58()) return known;
    const lamports = infos[i]?.lamports ?? 0;
    const ataInfo = infos[shares.length + i];
    const tokens = ataInfo && ataInfo.data.length >= AccountLayout.span ? AccountLayout.decode(ataInfo.data).amount : 0n;
    if (tokens > 0n) { asset = "USDC"; return { index: i, address: s.toBase58(), status: "sealed", units: tokens, lamports }; }
    if (lamports > SOL_CLAIM_RESERVE && !ataInfo) {
      asset ??= "SOL";
      return { index: i, address: s.toBase58(), status: "sealed", units: BigInt(lamports - SOL_CLAIM_RESERVE), lamports };
    }
    return { index: i, address: s.toBase58(), status: "empty", lamports };
  });

  // Anything not sealed: has it ever been used? Then it was opened.
  const unknown = states.filter((s) => s.status === "empty");
  const sigs = await inBatches(unknown, 5, (s) => conn.getSignaturesForAddress(new PublicKey(s.address), { limit: 1 }, "confirmed"));
  const newlyOpened: ShareState[] = [];
  unknown.forEach((s, k) => {
    const sig = sigs[k][0];
    if (!sig) return;
    Object.assign(s, { status: "opened", signature: sig.signature, at: sig.blockTime ?? null, units: undefined });
    newlyOpened.push(s);
  });

  // Who got each newly opened share, and how much, from the opening transaction itself.
  if (newlyOpened.length) {
    const txs = await conn.getParsedTransactions(newlyOpened.map((s) => s.signature!), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    newlyOpened.forEach((s, k) => {
      const tx = txs[k];
      if (!tx?.meta) return;
      const pre = tx.meta.preTokenBalances ?? [];
      const post = tx.meta.postTokenBalances ?? [];
      const mint = usdcMint.toBase58();
      const tokenGain = post
        .filter((b) => b.mint === mint && b.owner && b.owner !== s.address)
        .map((b) => {
          const before = pre.find((p) => p.accountIndex === b.accountIndex)?.uiTokenAmount.amount ?? "0";
          return { owner: b.owner!, delta: BigInt(b.uiTokenAmount.amount) - BigInt(before) };
        })
        .find((g) => g.delta > 0n);
      if (tokenGain) {
        asset = "USDC";
        s.recipient = tokenGain.owner;
        s.units = tokenGain.delta;
        return;
      }
      const keys = tx.transaction.message.accountKeys.map((a) => a.pubkey.toBase58());
      let best = -1, bestDelta = 0;
      keys.forEach((k2, j) => {
        const d = tx.meta!.postBalances[j] - tx.meta!.preBalances[j];
        if (k2 !== s.address && d > bestDelta) { best = j; bestDelta = d; }
      });
      if (best >= 0) {
        asset ??= "SOL";
        s.recipient = keys[best];
        // The recipient also got what was left of the fee reserve; show the share itself.
        s.units = BigInt(Math.max(0, bestDelta + tx.meta!.fee - SOL_CLAIM_RESERVE));
      }
    });
  }

  const sealed = states.filter((s) => s.status === "sealed");
  return {
    asset,
    shares: states,
    sealed: sealed.length,
    opened: states.filter((s) => s.status === "opened").length,
    remaining: sealed.reduce((a, s) => a + (s.units ?? 0n), 0n),
  };
}

// ---------- claiming ----------

const RACE = /already been opened|is empty|insufficient|simulation failed|rejected the transaction/i;

/**
 * Opens one random sealed share into `recipient`. If someone else opens that share at
 * the same moment, moves on to the next one.
 */
export async function claimShare(conn: Connection, keypairs: Keypair[], state: PacketState, recipient: PublicKey, usdcMint: PublicKey) {
  const me = recipient.toBase58();
  if (state.shares.some((s) => s.recipient === me)) throw new Error("This wallet already got a share of this packet.");
  if (keypairs.some((k) => k.publicKey.equals(recipient))) throw new Error("That's one of the packet's own addresses. Use your wallet address.");
  const order = state.shares.filter((s) => s.status === "sealed").map((s) => s.index);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(randomUnit() * (i + 1)) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (!order.length) throw new Error("Every share has been taken.");
  let last: unknown;
  for (const idx of order) {
    try {
      const res = await openEnvelope(conn, keypairs[idx], recipient, usdcMint);
      return { index: idx, signature: res.signature, asset: res.asset, units: state.shares[idx].units ?? res.units };
    } catch (e) {
      last = e;
      if (!RACE.test((e as Error)?.message ?? String(e))) throw e;
    }
  }
  throw last instanceof Error && /already been opened|is empty/.test(last.message) ? new Error("Someone beat you to the last share.") : last;
}

/** Sends every share that's still sealed back to `to` (the sender taking it back). */
export async function takeBackPacket(conn: Connection, keypairs: Keypair[], state: PacketState, to: PublicKey, usdcMint: PublicKey) {
  const done: string[] = [];
  for (const s of state.shares.filter((x) => x.status === "sealed")) {
    try {
      const res = await openEnvelope(conn, keypairs[s.index], to, usdcMint);
      done.push(res.signature);
    } catch (e) {
      if (!RACE.test((e as Error)?.message ?? String(e))) throw e; // someone opened it meanwhile
    }
  }
  return done;
}

export { seedToString };
