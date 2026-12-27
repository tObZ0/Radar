import { randomUUID } from "node:crypto";
import { z } from "zod";
import { LIMITS } from "@/lib/validation";
import { requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { body, rateLimit, route, UserError, zAddress } from "@/server/http";
import { mustToken } from "@/server/queries";

export const POST = route(async (req) => {
  const account = (await requireSession()).address.toLowerCase();
  await rateLimit(`update:${account}`, 10, 3600);
  const x = await body(req, z.object({ token: zAddress, body: z.string().trim().min(3, "Write at least 3 characters").max(LIMITS.update, `Use at most ${LIMITS.update} characters`) }));
  const t = await mustToken(x.token);
  if (t.creator !== account) throw new UserError("Only the creator can post updates.", 403);
  const id = randomUUID();
  await (await getDb()).insertInto("updates").values({ id, token: t.address, author: account, body: x.body, created_at: Date.now() }).execute();
  return { id };
});
