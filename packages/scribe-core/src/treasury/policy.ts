/**
 * Treasury Policy Engine. Pure and deterministic: the web app, the agent and the signing
 * service all evaluate the same rules, and the signing service re-evaluates independently
 * before it signs anything.
 */
import { isBitcoinAddress } from "../bitcoin/address";

export const TREASURY_ACTIONS = ["BTC_TRANSFER", "HOLDER_REWARD", "RUNE_BURN", "ORDINAL_PURCHASE", "BUYBACK", "HASHRATE_RENTAL"] as const;
export type TreasuryAction = (typeof TREASURY_ACTIONS)[number];

/**
 * What the execution service can actually do today. Marketplace-based actions (buybacks, ordinal
 * purchases) and hashrate rental need integrations that do not exist yet. They can be proposed
 * and approved, and the record is kept, but they cannot be executed.
 */
export const EXECUTABLE_ACTIONS: ReadonlySet<TreasuryAction> = new Set(["BTC_TRANSFER", "HOLDER_REWARD", "RUNE_BURN"]);

export type TreasuryPolicy = {
  maxPerTxSats: number;
  dailyLimitSats: number;
  monthlyLimitSats: number;
  minReserveSats: number;
  approvalThresholdSats: number;
  requiredApprovals: number;
  allowedActions: TreasuryAction[];
  /** Actions that always need human approval regardless of amount. */
  alwaysApprove: TreasuryAction[];
  maxFeeRate: number; // sat/vB ceiling for any treasury transaction
  emergencyPaused: boolean;
  destinationAllowlist: string[]; // empty = any valid address
};

export const DEFAULT_POLICY: TreasuryPolicy = {
  maxPerTxSats: 1_000_000, // 0.01 BTC
  dailyLimitSats: 2_000_000,
  monthlyLimitSats: 10_000_000,
  minReserveSats: 5_000_000,
  approvalThresholdSats: 250_000,
  requiredApprovals: 1,
  allowedActions: ["BTC_TRANSFER", "HOLDER_REWARD", "RUNE_BURN"],
  alwaysApprove: ["RUNE_BURN", "ORDINAL_PURCHASE", "BUYBACK", "HASHRATE_RENTAL"],
  maxFeeRate: 100,
  emergencyPaused: false,
  destinationAllowlist: [],
};

export type ProposalInput = {
  action: TreasuryAction;
  amountSats: number;
  destination: string | null;
  feeRate: number;
  /** Proposals originated by the autonomous agent always need human approval. */
  createdByAgent: boolean;
};

export type TreasuryState = {
  /** Confirmed balance from chain data, or null if it could not be read. */
  balanceSats: number | null;
  spentLast24hSats: number;
  spentLast30dSats: number;
  approvals: number;
};

export type Check = { rule: string; ok: boolean; detail: string };

export type PolicyResult = {
  allowed: boolean;
  requiresApproval: boolean;
  approved: boolean;
  executable: boolean;
  checks: Check[];
  violations: string[];
  estimatedFeeSats: number;
  balanceAfterSats: number | null;
};

/** Conservative vsize for a P2TR spend: ~2 inputs, 2 outputs (+ OP_RETURN for burns). */
export function estimateVsize(action: TreasuryAction, inputs = 2): number {
  const outputs = action === "RUNE_BURN" ? 3 : 2;
  return 11 + inputs * 58 + outputs * 43;
}

export function evaluatePolicy(p: ProposalInput, policy: TreasuryPolicy, state: TreasuryState): PolicyResult {
  const checks: Check[] = [];
  const add = (rule: string, ok: boolean, detail: string) => checks.push({ rule, ok, detail });
  const fee = Math.ceil(estimateVsize(p.action) * p.feeRate);
  const outflow = p.amountSats + fee;

  add("emergency_pause", !policy.emergencyPaused, policy.emergencyPaused ? "Treasury is under emergency pause" : "Not paused");
  add("action_allowed", policy.allowedActions.includes(p.action), `${p.action} ${policy.allowedActions.includes(p.action) ? "is" : "is not"} permitted by policy`);
  add("amount_positive", Number.isInteger(p.amountSats) && (p.amountSats > 0 || p.action === "RUNE_BURN"), `${p.amountSats} sats`);
  add("max_per_tx", p.amountSats <= policy.maxPerTxSats, `${p.amountSats} ≤ ${policy.maxPerTxSats} sats`);
  add("daily_limit", state.spentLast24hSats + outflow <= policy.dailyLimitSats, `${state.spentLast24hSats} spent + ${outflow} ≤ ${policy.dailyLimitSats} sats (24h)`);
  add("monthly_limit", state.spentLast30dSats + outflow <= policy.monthlyLimitSats, `${state.spentLast30dSats} spent + ${outflow} ≤ ${policy.monthlyLimitSats} sats (30d)`);
  add("fee_rate", p.feeRate > 0 && p.feeRate <= policy.maxFeeRate, `${p.feeRate} sat/vB ≤ ${policy.maxFeeRate}`);
  if (state.balanceSats === null) add("reserve", false, "Treasury balance unavailable — cannot verify reserve");
  else add("reserve", state.balanceSats - outflow >= policy.minReserveSats, `${state.balanceSats} − ${outflow} ≥ reserve ${policy.minReserveSats} sats`);
  if (p.action !== "RUNE_BURN") {
    const validDest = !!p.destination && isBitcoinAddress(p.destination);
    add("destination_valid", validDest, validDest ? p.destination! : "Missing or invalid Bitcoin address");
    if (policy.destinationAllowlist.length > 0) add("destination_allowlisted", !!p.destination && policy.destinationAllowlist.includes(p.destination), "Destination must be on the allowlist");
  }
  const executable = EXECUTABLE_ACTIONS.has(p.action);
  add("executable", executable, executable ? "Execution service supports this action" : "No execution integration exists for this action yet");

  const requiresApproval = p.createdByAgent || policy.alwaysApprove.includes(p.action) || p.amountSats >= policy.approvalThresholdSats;
  const approved = state.approvals >= Math.max(1, policy.requiredApprovals);
  const violations = checks.filter((c) => !c.ok && c.rule !== "executable").map((c) => c.rule);
  return {
    allowed: violations.length === 0,
    requiresApproval,
    approved: !requiresApproval || approved,
    executable,
    checks,
    violations,
    estimatedFeeSats: fee,
    balanceAfterSats: state.balanceSats === null ? null : state.balanceSats - outflow,
  };
}

/** Final gate used immediately before signing: policy allowed, approved, executable. */
export const mayExecute = (r: PolicyResult) => r.allowed && r.approved && r.executable;
