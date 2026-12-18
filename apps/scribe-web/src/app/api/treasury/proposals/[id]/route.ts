import { z } from "zod";
import { audit, treasuryPolicyRow } from "@scribe/db";
import type { TreasuryAction } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { previewPolicy } from "@/lib/server/treasury";
import { signerCall } from "@/lib/server/signer";

export const dynamic = "force-dynamic";
const Input = z.object({ action: z.enum(["approve", "reject", "cancel", "simulate", "execute", "recheck"]), note: z.string().max(500).optional() });

export const POST = route<{ id: string }>(async ({ req, params, admin, ip }) => {
  const { action, note } = await body(req, Input);
  const by = admin!.username;
  const p = await prisma.treasuryProposal.findUnique({ where: { id: params.id }, include: { approvals: true } });
  if (!p) throw new ApiError(404, "Proposal not found");
  const approvals = () => prisma.treasuryApproval.count({ where: { proposalId: p.id, decision: "APPROVE" } });
  const evaluate = async () => previewPolicy({ id: p.id, action: p.action as TreasuryAction, amountSats: Number(p.amountSats), destination: p.destination, feeRate: p.feeRate, createdBy: p.createdBy, approvals: await approvals() });

  switch (action) {
    case "approve":
    case "reject": {
      if (p.status !== "PENDING_APPROVAL") throw new ApiError(409, "Only proposals awaiting approval can be decided");
      if (p.approvals.some((a) => a.adminId === admin!.id)) throw new ApiError(409, "You have already recorded a decision on this proposal");
      await prisma.treasuryApproval.create({ data: { proposalId: p.id, adminId: admin!.id, decision: action === "approve" ? "APPROVE" : "REJECT", note } });
      if (action === "reject") {
        await prisma.treasuryProposal.update({ where: { id: p.id }, data: { status: "REJECTED" } });
      } else {
        const policy = await treasuryPolicyRow(prisma);
        const n = await approvals();
        const result = await evaluate();
        await prisma.treasuryProposal.update({ where: { id: p.id }, data: { policyResult: JSON.parse(JSON.stringify(result)), ...(n >= policy.requiredApprovals ? { status: "APPROVED" } : {}) } });
      }
      break;
    }
    case "cancel": {
      const r = await prisma.treasuryProposal.updateMany({ where: { id: p.id, status: { in: ["PENDING_APPROVAL", "APPROVED", "FAILED"] } }, data: { status: "CANCELLED" } });
      if (!r.count) throw new ApiError(409, "This proposal can no longer be cancelled");
      break;
    }
    case "recheck": {
      const result = await evaluate();
      await prisma.treasuryProposal.update({ where: { id: p.id }, data: { policyResult: JSON.parse(JSON.stringify(result)) } });
      break;
    }
    case "simulate": {
      try {
        await signerCall("/simulate", { proposalId: p.id, actor: by });
      } catch (e) {
        throw new ApiError(502, e instanceof Error ? e.message : String(e));
      }
      break;
    }
    case "execute": {
      if (p.status !== "APPROVED") throw new ApiError(409, "Only approved proposals can be executed");
      const policy = await treasuryPolicyRow(prisma);
      if (policy.emergencyPaused) throw new ApiError(409, "Treasury is under emergency pause");
      try {
        // The signing service re-evaluates policy against a fresh balance and claims the proposal atomically.
        await signerCall("/execute", { proposalId: p.id, actor: by });
      } catch (e) {
        await audit(prisma, by, "treasury.execute_request_failed", p.id, { error: e instanceof Error ? e.message : String(e) }, ip);
        throw new ApiError(502, e instanceof Error ? e.message : String(e));
      }
      break;
    }
  }
  await audit(prisma, by, `treasury.${action}`, p.id, { note }, ip);
  return { proposal: await prisma.treasuryProposal.findUnique({ where: { id: p.id }, include: { approvals: true } }) };
}, { admin: true });
