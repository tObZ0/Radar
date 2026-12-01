import type { Address, PublicClient } from "viem";
import type { PaymentPlan } from "./plan";

/** Gas a recipient needs to collect a token payment: token transfer + native sweep, with headroom. */
export const TOKEN_SWEEP_GAS_BUDGET = 150_000n;

export async function feeQuote(client: PublicClient) {
  const fees = await client.estimateFeesPerGas();
  const maxFeePerGas = fees.maxFeePerGas ?? fees.gasPrice ?? 0n;
  return { maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas ?? 0n };
}

/** Default HYPE allowance for token payments: twice the cost of collecting at today's max fee. */
export async function suggestGasStipend(client: PublicClient): Promise<bigint> {
  const { maxFeePerGas } = await feeQuote(client);
  return TOKEN_SWEEP_GAS_BUDGET * maxFeePerGas * 2n;
}

export interface PlanFeeEstimate {
  gas: bigint[];
  maxFeePerGas: bigint;
  /** Upper bound the sender pays in network fees. */
  maxNetworkFee: bigint;
  /** Native currency leaving the sender's wallet (amount if native, stipend) + max fees. */
  maxNativeOut: bigint;
}

export async function estimatePlanFees(client: PublicClient, account: Address, plan: PaymentPlan): Promise<PlanFeeEstimate> {
  const { maxFeePerGas } = await feeQuote(client);
  // Token transfer must be estimated before the stipend/announce, which do not depend on it.
  const gas = await Promise.all(plan.calls.map((c) => client.estimateGas({ account, to: c.to, value: c.value, data: c.data })));
  const padded = gas.map((g) => (g * 12n) / 10n);
  const maxNetworkFee = padded.reduce((a, b) => a + b, 0n) * maxFeePerGas;
  const valueOut = plan.calls.reduce((a, c) => a + c.value, 0n);
  return { gas: padded, maxFeePerGas, maxNetworkFee, maxNativeOut: valueOut + maxNetworkFee };
}
