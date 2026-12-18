import { z } from "zod";
import { audit } from "@scribe/db";
import { TREASURY_ACTIONS } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { previewPolicy } from "@/lib/server/treasury";

export const dynamic = "force-dynamic";
const Input = z.object({
  action: z.enum(TREASURY_ACTIONS),
  amountSats: z.number().int().min(0).max(21e14),
  destination: z.string().trim().max(100).nullable().default(null),
  feeRate: z.number().int().min(1).max(5000),
  rationale: z.string().trim().min(10).max(2000),
  params: z.object({ runeId: z.string().regex(/^\d+:\d+$/).optional(), amount: z.string().regex(/^\d+$/).optional(), utxo: z.string().regex(/^[0-9a-f]{64}:\d+$/).optional() }).strict().default({}),
});

/** Creates a proposal. Nothing is signed here; execution is a separate, authorized step. */
export const POST = route(async ({ req, admin, ip }) => {
  const input = await body(req, Input);
  if (input.action === "RUNE_BURN" && (!input.params.runeId || !input.params.amount || !input.params.utxo)) throw new ApiError(400, "A rune burn needs the rune id, the amount in base units and the treasury UTXO holding it");
  const result = await previewPolicy({ ...input, createdBy: admin!.username, approvals: 0 });
  if (result.checks.some((c) => c.rule === "emergency_pause" && !c.ok)) throw new ApiError(409, "Treasury is under emergency pause");
  const status = result.allowed && !result.requiresApproval ? "APPROVED" : "PENDING_APPROVAL";
  const p = await prisma.treasuryProposal.create({
    data: { action: input.action, amountSats: BigInt(input.amountSats), destination: input.destination, feeRate: input.feeRate, rationale: input.rationale, params: input.params, createdBy: admin!.username, status, policyResult: JSON.parse(JSON.stringify(result)) },
  });
  await audit(prisma, admin!.username, "treasury.propose", p.id, { ...input, allowed: result.allowed, violations: result.violations }, ip);
  return { proposal: p, policy: result };
}, { admin: true });
