import { getAddress } from "viem";
import type { NotificationItem } from "@/lib/types";
import { getSession, requireSession } from "@/server/auth";
import { syncChain } from "@/server/chain";
import { ensureDemo } from "@/server/demo";
import { getDb } from "@/server/db";
import { route } from "@/server/http";

export const GET = route(async () => {
  const s = await getSession();
  if (!s) return { items: [] };
  await ensureDemo(); await syncChain();
  const rows = await (await getDb()).selectFrom("notifications").selectAll().where("account", "=", s.address.toLowerCase()).orderBy("created_at", "desc").limit(30).execute();
  return { items: rows.map((r): NotificationItem => ({ id: r.id, token: getAddress(r.token), message: r.message, read: !!r.is_read, at: r.created_at })) };
});
/** Marks everything as read. */
export const POST = route(async () => {
  const s = await requireSession();
  await (await getDb()).updateTable("notifications").set({ is_read: 1 }).where("account", "=", s.address.toLowerCase()).execute();
  return { ok: true };
});
