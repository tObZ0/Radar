import { ok, route } from "@/lib/server/api";
import { revokeSession } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
/** POST /api/auth/logout — revoke session server-side and clear cookie. */
export const POST = route({ rpm: 30 }, async () => {
  await revokeSession();
  return ok({ signedOut: true });
});
