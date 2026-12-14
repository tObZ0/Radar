import { z } from "zod";
import { prisma } from "@rune/db";
import { body, HttpError, route } from "@/lib/server/api";
import { createSession, recentFailures, recordAttempt } from "@/lib/server/auth";
import { DUMMY_HASH, verifyPassword } from "@/lib/server/password";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(1).max(200) });

export const POST = route({ rpm: 20 }, async ({ req, ip }) => {
  const b = await body(req, Body);
  const keys = [`email:${b.email}`, `ip:${ip}`];
  const [byEmail, byIp] = await Promise.all(keys.map(recentFailures));
  if (byEmail! >= 8 || byIp! >= 30) throw new HttpError(429, "Too many failed sign-in attempts. Try again in 15 minutes.", "LOCKED");
  const user = await prisma.user.findUnique({ where: { email: b.email } });
  const ok = await verifyPassword(b.password, user?.passwordHash ?? DUMMY_HASH);
  await recordAttempt(keys, ok && !!user);
  if (!user || !ok) throw new HttpError(401, "Email or password is incorrect", "BAD_CREDENTIALS");
  await createSession(user.id, req.headers.get("user-agent"));
  return { user: { id: user.id, email: user.email, displayName: user.displayName } };
});
