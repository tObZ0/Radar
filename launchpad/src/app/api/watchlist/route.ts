import { z } from "zod";
import { requireSession, getSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { body, rateLimit, route, UserError, zAddress } from "@/server/http";
import { listTokens, mustToken } from "@/server/queries";

export const GET = route(async () => {
  const s = await getSession();
  if (!s) return { items: [] };
  const rows = await (await getDb()).selectFrom("watchlist").select("token").where("account", "=", s.address.toLowerCase()).execute();
  return { items: (await listTokens({ addresses: rows.map((r) => r.token), limit: 200 })).items };
});
export const POST = route(async (req) => {
  const account = (await requireSession()).address.toLowerCase();
  await rateLimit(`watch:${account}`, 60, 60);
  const { token, saved } = await body(req, z.object({ token: zAddress, saved: z.boolean() }));
  const db = await getDb();
  if (!saved) await db.deleteFrom("watchlist").where("account", "=", account).where("token", "=", token).execute();
  else {
    await mustToken(token);
    const { n } = await db.selectFrom("watchlist").select((e) => e.fn.countAll<number>().as("n")).where("account", "=", account).executeTakeFirstOrThrow();
    if (Number(n) >= 200) throw new UserError("A watchlist can hold 200 tokens.");
    await db.insertInto("watchlist").values({ account, token, created_at: Date.now() }).onConflict((c) => c.columns(["account", "token"]).doNothing()).execute();
  }
  return { saved };
});
