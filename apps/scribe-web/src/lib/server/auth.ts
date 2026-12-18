import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextRequest } from "next/server";
import { prisma } from "@scribe/db";

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number }) => Promise<Buffer>;
const PARAMS = { N: 16384, r: 8, p: 1 };
export const SESSION_COOKIE = "scribe_session";
const SESSION_HOURS = Number(process.env.SCRIBE_SESSION_HOURS ?? 12);

export async function hashPassword(pw: string): Promise<string> {
  if (pw.length < 12) throw new Error("Password must be at least 12 characters");
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, PARAMS);
  return `scrypt$${PARAMS.N}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, salt, key] = stored.split("$");
  if (alg !== "scrypt" || !n || !salt || !key) return false;
  const derived = await scrypt(pw, Buffer.from(salt, "base64"), 64, { ...PARAMS, N: Number(n) });
  const expected = Buffer.from(key, "base64");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export type AdminIdentity = { id: string; username: string };

export async function createSession(adminId: string, ip: string | null) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await prisma.adminSession.create({ data: { tokenHash: sha(token), adminId, expiresAt, ip } });
  return { token, expiresAt };
}

export async function revokeSession(token: string) {
  await prisma.adminSession.deleteMany({ where: { tokenHash: sha(token) } });
}

export async function adminFromToken(token: string | undefined | null): Promise<AdminIdentity | null> {
  if (!token) return null;
  const s = await prisma.adminSession.findUnique({ where: { tokenHash: sha(token) }, include: { admin: true } });
  if (!s || s.expiresAt < new Date()) return null;
  return { id: s.admin.id, username: s.admin.username };
}

export const currentAdmin = (req: NextRequest) => adminFromToken(req.cookies.get(SESSION_COOKIE)?.value);

/** Admin for server components (reads the session cookie). */
export async function pageAdmin(): Promise<AdminIdentity | null> {
  const { cookies } = await import("next/headers");
  return adminFromToken((await cookies()).get(SESSION_COOKIE)?.value);
}

let dummy: Promise<string> | null = null;
/** A real hash of a random password, used so unknown usernames cost the same scrypt time. */
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(18).toString("base64")));
