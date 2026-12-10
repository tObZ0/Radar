/**
 * Client-side launch pipeline.
 *
 *   1. upload image + metadata JSON (via /api/ipfs → Pinata IPFS or Vercel Blob)
 *   2. ask /api/launch for an unsigned Pump.fun "create" transaction (built by PumpPortal)
 *   3. append an SPL Memo instruction carrying the Qseal fingerprint and commitment digest
 *   4. sign with the browser-held mint keypair, then with the user's wallet
 *   5. send and confirm
 *
 * Keys never leave the browser: the server only relays public data.
 *
 * PAIR NOTE: Pump.fun's bonding curve is quoted in SOL today. Qseal records the WBTC pair in
 * the sealed commitment, the token metadata and the on-chain memo. When a WBTC-quoted pool
 * is available from the launch provider, only `buildCreateTx` (and /api/launch) need to change:
 * the seal, memo and signing flow stay as they are.
 */
import {
  AddressLookupTableAccount,
  Connection,
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { Buffer } from "buffer";
import { MEMO_PROGRAM_ID, PAIR } from "./config";
import { memoFor, shortFingerprint, type SealCertificate } from "./seal";

export type LaunchStep = "upload" | "build" | "seal" | "sign" | "send" | "confirm" | "done";

export interface LaunchInput {
  connection: Connection;
  owner: PublicKey;
  signTransaction: <T extends VersionedTransaction>(tx: T) => Promise<T>;
  mint: Keypair;
  name: string;
  symbol: string;
  description: string;
  image: File;
  website?: string;
  twitter?: string;
  telegram?: string;
  devBuySol: number;
  certificate: SealCertificate;
  onStep?: (s: LaunchStep) => void;
}

export interface LaunchOutput {
  signature: string;
  mint: string;
  metadataUri: string;
  image?: string;
}

/** Description stored in token metadata, with the seal appended so it shows up on Pump.fun. */
export function sealedDescription(description: string, cert: SealCertificate): string {
  return `${description.trim()}\n\nQsealed · paired with ${PAIR.symbol} · ${shortFingerprint(cert.fingerprint)}\nfp:${cert.fingerprint}`;
}

async function uploadMetadata(i: LaunchInput): Promise<{ metadataUri: string; image?: string }> {
  const fd = new FormData();
  fd.append("file", i.image);
  fd.append("name", i.name);
  fd.append("symbol", i.symbol);
  fd.append("description", sealedDescription(i.description, i.certificate));
  if (i.website) fd.append("website", i.website);
  if (i.twitter) fd.append("twitter", i.twitter);
  if (i.telegram) fd.append("telegram", i.telegram);
  const res = await fetch("/api/ipfs", { method: "POST", body: fd });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Metadata upload failed");
  return { metadataUri: body.metadataUri, image: body.image };
}

async function buildCreateTx(i: LaunchInput, metadataUri: string): Promise<VersionedTransaction> {
  const res = await fetch("/api/launch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      publicKey: i.owner.toBase58(),
      mint: i.mint.publicKey.toBase58(),
      name: i.name,
      symbol: i.symbol,
      uri: metadataUri,
      devBuySol: i.devBuySol,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Could not build launch transaction");
  return VersionedTransaction.deserialize(Buffer.from(body.transaction, "base64"));
}

/** Rebuild the transaction with a Memo instruction appended. Lookup tables are resolved if present. */
export async function withSealMemo(
  connection: Connection,
  tx: VersionedTransaction,
  owner: PublicKey,
  memo: string,
): Promise<VersionedTransaction> {
  const alts: AddressLookupTableAccount[] = [];
  for (const l of tx.message.addressTableLookups) {
    const { value } = await connection.getAddressLookupTable(l.accountKey);
    if (!value) throw new Error(`Lookup table ${l.accountKey.toBase58()} not found`);
    alts.push(value);
  }
  const msg = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: alts });
  msg.instructions.push(
    new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM_ID),
      keys: [{ pubkey: owner, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, "utf8"),
    }),
  );
  return new VersionedTransaction(msg.compileToV0Message(alts));
}

async function confirm(connection: Connection, signature: string, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const st = value[0];
    if (st?.err) throw new Error(`Transaction failed: ${JSON.stringify(st.err)}`);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Timed out waiting for confirmation. Check the signature on Solscan before retrying.");
}

export async function launchCoin(i: LaunchInput): Promise<LaunchOutput> {
  i.onStep?.("upload");
  const { metadataUri, image } = await uploadMetadata(i);

  i.onStep?.("build");
  const base = await buildCreateTx(i, metadataUri);

  i.onStep?.("seal");
  const tx = await withSealMemo(i.connection, base, i.owner, memoFor(i.certificate));

  i.onStep?.("sign");
  tx.sign([i.mint]); // the new mint account must sign its own creation
  const signed = await i.signTransaction(tx);

  i.onStep?.("send");
  const signature = await i.connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 3 });

  i.onStep?.("confirm");
  await confirm(i.connection, signature);

  i.onStep?.("done");
  return { signature, mint: i.mint.publicKey.toBase58(), metadataUri, image };
}
