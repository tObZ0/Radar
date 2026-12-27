import "server-only";
import { randomBytes } from "node:crypto";
import { getAddress, keccak256, toBytes, toHex, type Address } from "viem";
import { z } from "zod";
import { hashTerms, KIND_INDEX, mineSalt, PERMIT_TTL_SECONDS, permitDigest, signDigest, verifyDigest, type LaunchTerms } from "@/lib/permit";
import { launchSchema } from "@/lib/validation";
import type { PermitResponse, TermsJson } from "@/lib/types";
import { getConfig, permitDomain, permitKeys, quoteBySymbol } from "./config";
import { getDb } from "./db";
import { UserError } from "./http";

/** Validates a draft, fixes its terms and signs a single-use permit for them. */
export async function issuePermit(creator: Address, draft: z.infer<typeof launchSchema>): Promise<PermitResponse> {
  const q = quoteBySymbol(draft.quote);
  if (!q) throw new UserError("That pricing token is not listed.");
  const db = await getDb();
  const keys = await permitKeys();
  if (draft.image && !(await db.selectFrom("images").select("hash").where("hash", "=", draft.image).executeTakeFirst())) throw new UserError("Upload the image again.");
  // Field order is fixed: the hash on-chain must be reproducible from this JSON.
  const metaJson = JSON.stringify({ name: draft.name, symbol: draft.symbol, description: draft.description, image: draft.image ?? "", website: draft.website ?? "" });
  const metadataHash = keccak256(toBytes(metaJson));
  await db.insertInto("metadata").values({ hash: metadataHash, json: metaJson }).onConflict((c) => c.column("hash").doNothing()).execute();

  const cfg = getConfig();
  const { salt, token } = await mineSalt(cfg.factory, cfg.tokenImpl, creator);
  const taxed = draft.kind === "taxed";
  const terms: LaunchTerms = {
    creator: getAddress(creator), kind: KIND_INDEX[draft.kind], name: draft.name, symbol: draft.symbol, metadataHash, quote: q.address, target: BigInt(q.target),
    buyTaxBps: taxed ? draft.buyTaxPct * 100 : 0, sellTaxBps: taxed ? draft.sellTaxPct * 100 : 0, maxSharesPerWallet: draft.kind === "fair" ? draft.walletLimitShares : 0, salt,
  };
  const permitId = toHex(randomBytes(32));
  const expiresAt = Math.floor(Date.now() / 1000) + PERMIT_TTL_SECONDS;
  const digest = permitDigest(permitDomain(), hashTerms(terms), permitId, BigInt(expiresAt));
  const signature = signDigest(digest, keys.secretKey);
  if (!verifyDigest(digest, signature, keys.publicKey)) throw new Error("Self-check of a new permit failed");
  const termsJson: TermsJson = { ...terms, target: terms.target.toString() };
  await db.insertInto("permits").values({ id: permitId, creator: creator.toLowerCase(), digest, terms: JSON.stringify(termsJson), signature, expires_at: expiresAt, status: "issued", token: token.toLowerCase(), created_at: Date.now() }).execute();
  return { terms: termsJson, permitId, expiresAt, signature, digest, publicKey: toHex(keys.publicKey), token };
}
