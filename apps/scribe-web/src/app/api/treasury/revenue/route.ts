import { z } from "zod";
import { audit } from "@scribe/db";
import { isBitcoinAddress } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
/**
 * Registers a planned revenue source. Scribe has no revenue integrations, so every source is
 * recorded as NOT_INTEGRATED and contributes nothing to balances or reports.
 */
export const POST = route(async ({ req, admin, ip }) => {
  const input = await body(req, z.object({ name: z.string().trim().min(2).max(80), kind: z.string().trim().min(2).max(40), address: z.string().trim().max(100).optional(), notes: z.string().max(500).optional() }));
  if (input.address && !isBitcoinAddress(input.address)) throw new ApiError(400, "Not a valid Bitcoin address");
  const s = await prisma.revenueSource.create({ data: { ...input, status: "NOT_INTEGRATED" } });
  await audit(prisma, admin!.username, "treasury.revenue_add", s.id, input, ip);
  return { source: s };
}, { admin: true });

export const DELETE = route(async ({ req, admin, ip }) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new ApiError(400, "id required");
  await prisma.revenueSource.delete({ where: { id } }).catch(() => {
    throw new ApiError(404, "Not found");
  });
  await audit(prisma, admin!.username, "treasury.revenue_remove", id, {}, ip);
  return { ok: true };
}, { admin: true });
