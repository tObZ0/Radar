import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { hashPassword, verifyPassword } from "@scribe/core";
import { prisma } from "@scribe/db";

export const SESSION_COOKIE = "scribe_session";
const SESSION_HOURS = Number(process.env.SCRIBE_SESSION_HOURS ?? 12);

export { hashPassword, verifyPassword };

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
