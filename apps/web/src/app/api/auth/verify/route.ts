import { z } from "zod";
import { ok, parseBody, route } from "@/lib/server/api";
import { setSessionCookie, verifySiwe } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
const body = z.object({ message: z.string().min(50).max(4000), signature: z.string().regex(/^0x[0-9a-fA-F]+$/) });

/** POST /api/auth/verify — verify EIP-4361 message + signature; sets httpOnly session cookie. */
export const POST = route({ rpm: 20 }, async ({ req }) => {
  const { message, signature } = await parseBody(req, body);
  const s = await verifySiwe({ message, signature: signature as `0x${string}`, userAgent: req.headers.get("user-agent") });
  await setSessionCookie(s.token, s.expiresAt);
  return ok({ address: s.address, expiresAt: s.expiresAt });
});
