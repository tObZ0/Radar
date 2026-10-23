import { ok, route } from "@/lib/server/api";
import { getSession } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
/** GET /api/auth/session — current session or null. */
export const GET = route({ rpm: 120 }, async () => {
  const s = await getSession();
  return ok(s ? { address: s.address, expiresAt: s.expiresAt } : null);
});
