import { route, ok } from "@/lib/server/http";
import { revokeSession, SESSION_COOKIE } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const POST = route(async ({ req }) => {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(token);
  const res = ok({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
