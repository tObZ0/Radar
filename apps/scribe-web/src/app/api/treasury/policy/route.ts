import { z } from "zod";
import { audit } from "@scribe/db";
import { TREASURY_ACTIONS, isBitcoinAddress } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
const sats = z.number().int().min(0).max(21e14);
const Schema = z
  .object({
    maxPerTxSats: sats,
    dailyLimitSats: sats,
    monthlyLimitSats: sats,
    minReserveSats: sats,
    approvalThresholdSats: sats,
    requiredApprovals: z.number().int().min(1).max(10),
    allowedActions: z.array(z.enum(TREASURY_ACTIONS)),
    alwaysApprove: z.array(z.enum(TREASURY_ACTIONS)),
    maxFeeRate: z.number().int().min(1).max(2000),
    destinationAllowlist: z.array(z.string().trim()).max(200),
  })
  .partial()
  .strict();

export const PATCH = route(async ({ req, admin, ip }) => {
  const input = await body(req, Schema);
  const bad = input.destinationAllowlist?.filter((a) => !isBitcoinAddress(a));
  if (bad?.length) throw new ApiError(400, `Not valid addresses: ${bad.join(", ")}`);
  const cur = await prisma.treasuryPolicy.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  const next = { daily: input.dailyLimitSats ?? Number(cur.dailyLimitSats), monthly: input.monthlyLimitSats ?? Number(cur.monthlyLimitSats), perTx: input.maxPerTxSats ?? Number(cur.maxPerTxSats) };
  if (next.perTx > next.daily || next.daily > next.monthly) throw new ApiError(400, "Limits must satisfy per-transaction ≤ daily ≤ monthly");
  const data = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === "number" && k.endsWith("Sats") ? BigInt(v) : v]));
  const p = await prisma.treasuryPolicy.update({ where: { id: 1 }, data: { ...data, updatedBy: admin!.username } });
  await audit(prisma, admin!.username, "treasury.policy_update", null, input as Record<string, unknown>, ip);
  return { policy: p };
}, { admin: true });
