import { randomUUID } from "node:crypto";
import { getAddress } from "viem";
import { z } from "zod";
import { alertSchema } from "@/lib/validation";
import type { AlertItem } from "@/lib/types";
import { getSession, requireSession } from "@/server/auth";
import { getDb } from "@/server/db";
import { body, rateLimit, route, UserError, zAddress } from "@/server/http";
import { mustToken } from "@/server/queries";

export const GET = route(async () => {
  const s = await getSession();
  if (!s) return { items: [] };
  const rows = await (await getDb()).selectFrom("alerts").innerJoin("tokens", "tokens.address", "alerts.token").select(["alerts.id", "alerts.token", "alerts.type", "alerts.threshold", "alerts.status", "alerts.created_at", "tokens.symbol"])
    .where("alerts.account", "=", s.address.toLowerCase()).orderBy("alerts.created_at", "desc").limit(100).execute();
  return { items: rows.map((r): AlertItem => ({ id: r.id, token: getAddress(r.token), symbol: r.symbol, type: r.type, threshold: r.threshold, status: r.status, at: r.created_at })) };
});
export const POST = route(async (req) => {
  const account = (await requireSession()).address.toLowerCase();
  await rateLimit(`alert:${account}`, 20, 60);
  const x = await body(req, alertSchema);
  const t = await mustToken(zAddress.parse(x.token));
  if (t.graduated && (x.type === "progress" || x.type === "graduation")) throw new UserError("This token has already graduated.");
  if (x.type === "progress" && t.progress_bps >= x.threshold * 100) throw new UserError(`This launch is already past ${x.threshold}%.`);
  const db = await getDb();
  const { n } = await db.selectFrom("alerts").select((e) => e.fn.countAll<number>().as("n")).where("account", "=", account).where("status", "=", "active").executeTakeFirstOrThrow();
  if (Number(n) >= 50) throw new UserError("You can have 50 active alerts.");
  const id = randomUUID();
  await db.insertInto("alerts").values({ id, account, token: t.address, type: x.type, threshold: x.type === "graduation" ? 0 : x.threshold, baseline: t.price_num, status: "active", created_at: Date.now() }).execute();
  return { id };
});
export const DELETE = route(async (req) => {
  const account = (await requireSession()).address.toLowerCase();
  const { id } = await body(req, z.object({ id: z.uuid() }));
  await (await getDb()).deleteFrom("alerts").where("id", "=", id).where("account", "=", account).execute();
  return { ok: true };
});
