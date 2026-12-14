/**
 * Sealpay envelopes.
 *
 * An envelope is a one-time Solana wallet whose 32-byte seed exists only in the
 * envelope link (after the `#`, which browsers never send to a server). The sender
 * funds it from their own wallet; whoever opens the link signs a transfer out of it
 * to their own wallet. Sealpay never holds funds or keys. The amount, the asset and
 * whether it has been opened are always read from the chain, never from the link.
 *
 * Everything here is plain functions over web3.js so it runs in the browser and in
 * the devnet test alike.
 */
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  ACCOUNT_SIZE,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import bs58 from "bs58";

export type Asset = "SOL" | "USDC";
export const USDC_DECIMALS = 6;

/** Smallest SOL envelope: a brand-new recipient wallet must end up rent-exempt (0.00089 SOL). */
export const MIN_SOL = 0.001;
/** Smallest USDC envelope. */
export const MIN_USDC = 0.01;

/** Extra lamports a SOL envelope carries so the recipient receives the exact amount sent. */
export const SOL_CLAIM_RESERVE = 20_000;
/**
 * Extra SOL a USDC envelope carries: it pays for the recipient's USDC account if they
 * don't have one yet, plus fees. Whatever is left goes to the recipient on opening.
 */
export const USDC_SOL_RESERVE = 2_100_000;

const CU_PRICE_MICROLAMPORTS = 20_000;

// ---------- keys & links ----------

export function newEnvelopeSeed(): Uint8Array {
  const seed = new Uint8Array(32);
  crypto.getRandomValues(seed);
  return seed;
}

export const envelopeKeypair = (seed: Uint8Array) => Keypair.fromSeed(seed);
export const seedToString = (seed: Uint8Array) => bs58.encode(seed);

export function seedFromString(s: string): Uint8Array | null {
  try {
    const b = bs58.decode(s.trim());
    return b.length === 32 ? b : null;
  } catch {
    return null;
  }
}

export type Network = "solana" | "base" | "bitcoin";

export type LinkData = {
  seed: Uint8Array;
  /** Which chain the envelope lives on (Solana when absent). */
  chain?: Network;
  /** Asset hint for chains where it can't be told from the chain alone (Base: USDC or ETH). */
  asset?: string;
  /** Who it's for, as the sender wrote it (shown on the envelope only). */
  to?: string;
  from?: string;
  note?: string;
};

/** Builds the envelope link. All data lives in the fragment, which never reaches a server. */
export function envelopeLink(origin: string, d: LinkData): string {
  const p = new URLSearchParams();
  p.set("k", seedToString(d.seed));
  if (d.chain && d.chain !== "solana") p.set("c", d.chain);
  if (d.asset && d.chain && d.chain !== "solana") p.set("a", d.asset);
  if (d.to) p.set("to", d.to);
  if (d.from) p.set("from", d.from);
  if (d.note) p.set("note", d.note);
  return `${origin.replace(/\/$/, "")}/open#${p.toString()}`;
}

export function parseEnvelopeHash(hash: string): LinkData | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const seed = seedFromString(p.get("k") ?? "");
  if (!seed) return null;
  const clip = (v: string | null, n: number) => (v ? v.slice(0, n) : undefined);
  const c = p.get("c");
  const chain: Network = c === "base" || c === "bitcoin" ? c : "solana";
  return { seed, chain, asset: clip(p.get("a"), 8), to: clip(p.get("to"), 120), from: clip(p.get("from"), 60), note: clip(p.get("note"), 140) };
}

// ---------- amounts ----------

/** Parses a decimal string into base units without floating-point error. */
export function toBaseUnits(amount: string, decimals: number): bigint | null {
  const m = /^\s*(\d+)(?:\.(\d*))?\s*$/.exec(amount);
  if (!m) return null;
  const frac = (m[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  if ((m[2] ?? "").length > decimals && /[1-9]/.test((m[2] ?? "").slice(decimals))) return null;
  return BigInt(m[1]) * 10n ** BigInt(decimals) + BigInt(frac || "0");
}

export function formatUnits(v: bigint, decimals: number, maxFrac = decimals): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = a / base;
  let frac = (a % base).toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toLocaleString("en-US")}${frac ? "." + frac : ""}`;
}

export const decimalsOf = (a: Asset) => (a === "SOL" ? 9 : USDC_DECIMALS);
export const minOf = (a: Asset) => (a === "SOL" ? MIN_SOL : MIN_USDC);

export function validateAmount(asset: Asset, amount: string): { ok: true; units: bigint } | { ok: false; error: string } {
  const units = toBaseUnits(amount, decimalsOf(asset));
  if (units === null) return { ok: false, error: "Enter an amount like 25 or 0.5" };
  const min = toBaseUnits(String(minOf(asset)), decimalsOf(asset))!;
  if (units < min) return { ok: false, error: `The smallest envelope is ${minOf(asset)} ${asset}` };
  return { ok: true, units };
}

// ---------- funding (sender's wallet signs) ----------

/** The instructions that move `units` of `asset` (plus its network reserve) from the sender into an envelope. */
export function fundInstructions(sender: PublicKey, envelope: PublicKey, asset: Asset, units: bigint, usdcMint: PublicKey): TransactionInstruction[] {
  if (asset === "SOL") {
    return [SystemProgram.transfer({ fromPubkey: sender, toPubkey: envelope, lamports: units + BigInt(SOL_CLAIM_RESERVE) })];
  }
  const from = getAssociatedTokenAddressSync(usdcMint, sender, true);
  const to = getAssociatedTokenAddressSync(usdcMint, envelope, true);
  return [
    createAssociatedTokenAccountIdempotentInstruction(sender, to, envelope, usdcMint),
    createTransferCheckedInstruction(from, usdcMint, to, sender, units, USDC_DECIMALS),
    SystemProgram.transfer({ fromPubkey: sender, toPubkey: envelope, lamports: USDC_SOL_RESERVE }),
  ];
}

export const priorityFeeInstruction = () => ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS });

export function buildFundTransaction(opts: {
  sender: PublicKey;
  envelope: PublicKey;
  asset: Asset;
  units: bigint;
  usdcMint: PublicKey;
}): Transaction {
  const { sender, envelope, asset, units, usdcMint } = opts;
  const tx = new Transaction().add(priorityFeeInstruction(), ...fundInstructions(sender, envelope, asset, units, usdcMint));
  tx.feePayer = sender;
  return tx;
}

/** A Solana Pay link for funding a SOL envelope from any mobile wallet, no connection needed. */
export function solanaPayUrl(envelope: PublicKey, solAmount: bigint, label = "Sealpay"): string {
  const total = solAmount + BigInt(SOL_CLAIM_RESERVE);
  const p = new URLSearchParams({ amount: formatUnits(total, 9).replace(/,/g, ""), label, message: "Seal an envelope" });
  return `solana:${envelope.toBase58()}?${p.toString()}`;
}

// ---------- reading state from the chain ----------

export type EnvelopeState =
  | { status: "empty" } // never funded
  | { status: "sealed"; asset: Asset; units: bigint; lamports: number }
  | { status: "opened"; signature: string; at: number | null };

export async function readEnvelope(conn: Connection, envelope: PublicKey, usdcMint: PublicKey): Promise<EnvelopeState> {
  const ata = getAssociatedTokenAddressSync(usdcMint, envelope, true);
  const [lamports, tokenInfo] = await Promise.all([
    conn.getBalance(envelope, "confirmed"),
    conn.getParsedAccountInfo(ata, "confirmed"),
  ]);
  const tokenAmount = (() => {
    const data = tokenInfo.value?.data;
    if (!data || !("parsed" in data)) return 0n;
    return BigInt(data.parsed?.info?.tokenAmount?.amount ?? "0");
  })();
  if (tokenAmount > 0n) return { status: "sealed", asset: "USDC", units: tokenAmount, lamports };
  if (lamports > SOL_CLAIM_RESERVE) {
    return { status: "sealed", asset: "SOL", units: BigInt(lamports - SOL_CLAIM_RESERVE), lamports };
  }
  const sigs = await conn.getSignaturesForAddress(envelope, { limit: 1 }, "confirmed");
  if (sigs.length === 0) return { status: "empty" };
  // Funded once and now (all but dust) moved out: it has been opened.
  return { status: "opened", signature: sigs[0].signature, at: sigs[0].blockTime ?? null };
}

// ---------- opening (envelope key signs, pays its own fees) ----------

/**
 * Builds the transaction that empties the envelope into `recipient`. The envelope pays
 * the network fee from its reserve, so the recipient needs no SOL to receive.
 */
export async function buildOpenTransaction(
  conn: Connection,
  envelope: Keypair,
  recipient: PublicKey,
  usdcMint: PublicKey,
): Promise<{ tx: Transaction; lastValidBlockHeight: number; asset: Asset; units: bigint }> {
  const state = await readEnvelope(conn, envelope.publicKey, usdcMint);
  if (state.status !== "sealed") throw new Error(state.status === "opened" ? "This envelope has already been opened." : "This envelope is empty.");
  if (recipient.equals(envelope.publicKey)) throw new Error("That's the envelope's own address. Use your wallet address.");

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const make = (sweep: number): TransactionInstruction[] => {
    if (state.asset === "SOL") {
      return [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
        SystemProgram.transfer({ fromPubkey: envelope.publicKey, toPubkey: recipient, lamports: sweep }),
      ];
    }
    const from = getAssociatedTokenAddressSync(usdcMint, envelope.publicKey, true);
    const to = getAssociatedTokenAddressSync(usdcMint, recipient, true);
    const ixs: TransactionInstruction[] = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
      createAssociatedTokenAccountIdempotentInstruction(envelope.publicKey, to, recipient, usdcMint),
      createTransferCheckedInstruction(from, usdcMint, to, envelope.publicKey, state.units, USDC_DECIMALS),
      createCloseAccountInstruction(from, envelope.publicKey, envelope.publicKey),
    ];
    if (sweep > 0) ixs.push(SystemProgram.transfer({ fromPubkey: envelope.publicKey, toPubkey: recipient, lamports: sweep }));
    return ixs;
  };
  const build = (sweep: number) => {
    const tx = new Transaction({ feePayer: envelope.publicKey, blockhash, lastValidBlockHeight }).add(...make(sweep));
    return tx;
  };

  // Work out exactly what's left for the recipient after the fee (and, for USDC, their token account).
  const fee = (await conn.getFeeForMessage(build(1).compileMessage(), "confirmed")).value ?? 10_000;
  let sweep: number;
  if (state.asset === "SOL") {
    sweep = state.lamports - fee;
  } else {
    const to = getAssociatedTokenAddressSync(usdcMint, recipient, true);
    const [toInfo, ataRent] = await Promise.all([
      conn.getAccountInfo(to, "confirmed"),
      conn.getMinimumBalanceForRentExemption(ACCOUNT_SIZE),
    ]);
    const refund = (await conn.getBalance(getAssociatedTokenAddressSync(usdcMint, envelope.publicKey, true), "confirmed")) || ataRent;
    sweep = state.lamports + refund - (toInfo ? 0 : ataRent) - fee;
    // A brand-new wallet can't receive less than the rent-exempt minimum; leave dust behind then.
    const recipientLamports = await conn.getBalance(recipient, "confirmed");
    const rentFloor = await conn.getMinimumBalanceForRentExemption(0);
    if (recipientLamports === 0 && sweep < rentFloor) sweep = 0;
  }
  if (sweep <= 0 && state.asset === "SOL") throw new Error("This envelope doesn't hold enough to cover the network fee.");

  const tx = build(sweep);
  tx.sign(envelope);
  return { tx, lastValidBlockHeight, asset: state.asset, units: state.asset === "SOL" ? BigInt(sweep) : state.units };
}

/**
 * Waits for a transaction by polling its status (no websocket, which some RPCs and
 * networks block). Gives up once the blockhash has expired.
 */
export async function confirmSignature(
  conn: Connection, signature: string, lastValidBlockHeight: number, timeoutMs = 90_000,
  /** Checked every few seconds; throwing from it stops the wait (e.g. someone else got there first). */
  watch?: () => Promise<void>,
) {
  const start = Date.now();
  for (let n = 1; ; n++) {
    const { value } = await conn.getSignatureStatuses([signature], { searchTransactionHistory: false });
    const st = value[0];
    if (st?.err) throw new Error(`The network rejected the transaction: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    if (Date.now() - start > timeoutMs || (await conn.getBlockHeight("confirmed")) > lastValidBlockHeight) {
      const again = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
      if (again && !again.err && again.confirmationStatus) return;
      throw new Error("The transaction expired before it was confirmed. Nothing moved; please try again.");
    }
    if (watch && n % 3 === 0) await watch();
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export async function openEnvelope(conn: Connection, envelope: Keypair, recipient: PublicKey, usdcMint: PublicKey) {
  const { tx, lastValidBlockHeight, asset, units } = await buildOpenTransaction(conn, envelope, recipient, usdcMint);
  const signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 5 });
  // If two people open the same envelope at once, the loser's transaction can't even pay
  // its fee and silently never lands. Spot that instead of waiting for it to expire.
  await confirmSignature(conn, signature, lastValidBlockHeight, undefined, async () => {
    if ((await conn.getBalance(envelope.publicKey, "confirmed")) >= SOL_CLAIM_RESERVE) return; // still full
    const [latest] = await conn.getSignaturesForAddress(envelope.publicKey, { limit: 1 }, "confirmed");
    if (latest && latest.signature !== signature && !latest.err) {
      const st = await conn.getSignatureStatuses([signature], { searchTransactionHistory: true });
      if (!st.value[0]?.confirmationStatus) throw new Error("This envelope has already been opened.");
    }
  });
  return { signature, asset, units };
}

export const lamportsToSol = (l: number | bigint) => formatUnits(BigInt(l), 9);
export { LAMPORTS_PER_SOL };
