import { z } from "zod";
import { prisma } from "@rune/db";
import { body, HttpError, route } from "@/lib/server/api";
import { createSession } from "@/lib/server/auth";
import { env } from "@/lib/server/env";
import { hashPassword } from "@/lib/server/password";

const Body = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(10, "at least 10 characters").max(200),
  displayName: z.string().trim().max(60).optional(),
});

export const POST = route({ rpm: 5 }, async ({ req }) => {
  if (!env().ALLOW_SIGNUP) throw new HttpError(403, "Registration is disabled on this deployment", "SIGNUP_DISABLED");
  const b = await body(req, Body);
  const exists = await prisma.user.findUnique({ where: { email: b.email } });
  if (exists) throw new HttpError(409, "An account with this email already exists", "CONFLICT");
  const user = await prisma.user.create({
    data: { email: b.email, passwordHash: await hashPassword(b.password), displayName: b.displayName || null, watchlists: { create: { name: "Default" } } },
  });
  await createSession(user.id, req.headers.get("user-agent"));
  return { user: { id: user.id, email: user.email, displayName: user.displayName } };
});
