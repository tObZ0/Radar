import { z } from "zod";
import { audit } from "@scribe/db";
import { route, body, ApiError, ok } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { verifyPassword, createSession, SESSION_COOKIE, dummyHash } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const POST = route(async ({ req, ip }) => {
  const { username, password } = await body(req, z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(256) }));
  const admin = await prisma.admin.findUnique({ where: { username } });
  // Verify against a dummy hash when the user doesn't exist so timing doesn't reveal usernames.
  const valid = await verifyPassword(password, admin?.passwordHash ?? (await dummyHash()));
  if (!admin || !valid) {
    await audit(prisma, username, "auth.login_failed", null, {}, ip);
    throw new ApiError(401, "Wrong username or password");
  }
  const { token, expiresAt } = await createSession(admin.id, ip);
  await audit(prisma, admin.username, "auth.login", null, {}, ip);
  const res = ok({ username: admin.username });
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
  return res;
}, { limit: { key: "login", max: 8, windowSec: 300 } });
