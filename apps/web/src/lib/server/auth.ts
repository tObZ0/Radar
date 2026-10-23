import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getAddress, verifyMessage, type Hex } from "viem";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { getChain } from "@radar/chains";
import { getClient } from "@radar/core";
import { prisma } from "@radar/db";
import { env } from "./env";

export const SESSION_COOKIE = "radar_session";
const NONCE_TTL_MS = 10 * 60_000;
const MAX_MESSAGE_AGE_MS = 10 * 60_000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** EIP-4361 nonce: ≥8 alphanumeric chars. 128 bits of entropy, single-use. */
export async function issueNonce(): Promise<string> {
  const nonce = randomBytes(16).toString("hex");
  await prisma.authNonce.create({ data: { nonce, expiresAt: new Date(Date.now() + NONCE_TTL_MS) } });
  // opportunistic cleanup
  await prisma.authNonce.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 3_600_000) } } });
  return nonce;
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

/** Atomically mark a nonce used. Returns false if unknown, expired, or already consumed (replay). */
export async function consumeNonce(nonce: string): Promise<boolean> {
  const r = await prisma.authNonce.updateMany({ where: { nonce, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  return r.count === 1;
}

export interface VerifyInput {
  message: string;
  signature: Hex;
  userAgent?: string | null;
}

/**
 * Verify a SIWE message + signature and create a session. Checks domain, URI
 * origin, chain, freshness, expiry and single-use nonce before signature.
 * EOAs are verified locally; contract wallets fall back to ERC-1271/6492 via RPC.
 */
export async function verifySiwe({ message, signature, userAgent }: VerifyInput) {
  const appUrl = new URL(env().APP_URL);
  const parsed = parseSiweMessage(message);
  if (!parsed.address || !parsed.nonce || !parsed.chainId || !parsed.domain || !parsed.uri) throw new AuthError("Malformed SIWE message");
  if (parsed.domain !== appUrl.host) throw new AuthError(`Domain mismatch: expected ${appUrl.host}`);
  if (new URL(parsed.uri).origin !== appUrl.origin) throw new AuthError("URI origin mismatch");
  if (parsed.version !== "1") throw new AuthError("Unsupported SIWE version");
  const issuedAt = parsed.issuedAt?.getTime() ?? 0;
  if (!issuedAt || Math.abs(Date.now() - issuedAt) > MAX_MESSAGE_AGE_MS) throw new AuthError("Message is too old or issuedAt missing");
  if (!validateSiweMessage({ message: parsed, domain: appUrl.host, time: new Date() })) throw new AuthError("Message expired or not yet valid");
  const chain = getChain(parsed.chainId);
  if (!chain) throw new AuthError(`Unsupported chain ${parsed.chainId}`);
  if (!(await consumeNonce(parsed.nonce))) throw new AuthError("Invalid, expired or already-used nonce");

  const address = getAddress(parsed.address);
  let valid = false;
  try {
    valid = await verifyMessage({ address, message, signature });
  } catch {
    valid = false;
  }
  if (!valid) {
    try {
      valid = await getClient(chain).verifyMessage({ address, message, signature });
    } catch {
      valid = false;
    }
  }
  if (!valid) throw new AuthError("Signature verification failed");

  const lower = address.toLowerCase();
  const identity = await prisma.walletIdentity.upsert({
    where: { address: lower },
    create: { address: lower, lastChain: chain.id, user: { create: {} } },
    update: { lastChain: chain.id, lastSeenAt: new Date() },
  });
  const token = randomBytes(32).toString("base64url");
  const ttl = env().SESSION_TTL_HOURS * 3_600_000;
  const expiresAt = new Date(Date.now() + ttl);
  await prisma.session.create({ data: { tokenHash: sha256(token), userId: identity.userId, address: lower, expiresAt, userAgent: userAgent?.slice(0, 200) } });
  return { token, expiresAt, userId: identity.userId, address };
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env().NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export interface SessionInfo {
  sessionId: string;
  userId: string;
  address: string;
  expiresAt: Date;
}

export async function getSession(): Promise<SessionInfo | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null;
  return { sessionId: s.id, userId: s.userId, address: s.address, expiresAt: s.expiresAt };
}

export async function revokeSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  jar.delete(SESSION_COOKIE);
}
