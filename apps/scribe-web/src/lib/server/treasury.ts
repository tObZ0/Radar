import "server-only";
import { evaluatePolicy, type TreasuryAction, type TreasuryPolicy, type PolicyResult } from "@scribe/core";
import { treasuryPolicyRow } from "@scribe/db";
import { prisma } from "./db";
import { sources } from "./providers";

export function policyFromRow(r: Awaited<ReturnType<typeof treasuryPolicyRow>>): TreasuryPolicy {
  return {
    maxPerTxSats: Number(r.maxPerTxSats),
    dailyLimitSats: Number(r.dailyLimitSats),
    monthlyLimitSats: Number(r.monthlyLimitSats),
    minReserveSats: Number(r.minReserveSats),
    approvalThresholdSats: Number(r.approvalThresholdSats),
    requiredApprovals: r.requiredApprovals,
    allowedActions: r.allowedActions as TreasuryAction[],
    alwaysApprove: r.alwaysApprove as TreasuryAction[],
    maxFeeRate: r.maxFeeRate,
    emergencyPaused: r.emergencyPaused,
    destinationAllowlist: r.destinationAllowlist,
  };
}

/** Same accounting the signing service uses: executed or in-flight proposals, amount + fee. */
export async function spentSince(since: Date, excludeId?: string): Promise<number> {
  const rows = await prisma.treasuryProposal.findMany({ where: { status: { in: ["EXECUTED", "EXECUTING"] }, executedAt: { gte: since }, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { amountSats: true, simulation: true } });
  return rows.reduce((a, r) => a + Number(r.amountSats) + Number((r.simulation as { feeSats?: number } | null)?.feeSats ?? 0), 0);
}

/** The signer-managed wallet whose balance funds treasury actions. */
export const signerWallet = () => prisma.treasuryWallet.findFirst({ where: { signerManaged: true } });

/**
 * Advisory policy evaluation shown in the UI. The signing service performs its own evaluation
 * against a fresh balance before it will sign; this one never authorizes anything.
 */
export async function previewPolicy(p: { id?: string; action: TreasuryAction; amountSats: number; destination: string | null; feeRate: number; createdBy: string; approvals: number }): Promise<PolicyResult> {
  const policy = policyFromRow(await treasuryPolicyRow(prisma));
  const w = await signerWallet();
  let balance: number | null = null;
  if (w) balance = await sources().esplora.address(w.address).then((s) => s.balanceSats).catch(() => null);
  const now = Date.now();
  return evaluatePolicy(
    { action: p.action, amountSats: p.amountSats, destination: p.destination, feeRate: p.feeRate, createdByAgent: p.createdBy === "agent" },
    policy,
    { balanceSats: balance, spentLast24hSats: await spentSince(new Date(now - 86400_000), p.id), spentLast30dSats: await spentSince(new Date(now - 30 * 86400_000), p.id), approvals: p.approvals },
  );
}
