import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@rune/db";

export const SESSION_COOKIE = "rl_session";
const SESSION_DAYS = 30;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export interface SessionUser { id: string; email: string; displayName: string | null }

export async function createSession(userId: string, userAgent: string | null) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.session.create({ data: { tokenHash: sha256(token), userId, expiresAt, userAgent: userAgent?.slice(0, 300) ?? null } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, email: true, displayName: true } } } });
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null;
  return s.user;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  jar.delete(SESSION_COOKIE);
}

/** Failed logins in the last 15 minutes for a key (email or IP). */
export async function recentFailures(key: string) {
  return prisma.loginAttempt.count({ where: { key, ok: false, at: { gt: new Date(Date.now() - 15 * 60_000) } } });
}
export async function recordAttempt(keys: string[], ok: boolean) {
  await prisma.loginAttempt.createMany({ data: keys.map((key) => ({ key, ok })) });
}
