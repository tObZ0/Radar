import type { Account, Address, Chain, Hex, PublicClient, WalletClient } from "viem";
import type { PaymentPlan } from "./plan";

export type ExecutionMode = "batch" | "sequential";

export interface ExecutionProgress {
  mode: ExecutionMode;
  /** Index of the call being processed (sequential), or -1 for a batch. */
  index: number;
  phase: "awaiting-signature" | "submitted" | "confirmed";
  hash?: Hex;
}

export class PaymentExecutionError extends Error {
  constructor(
    message: string,
    readonly completed: Hex[],
    readonly failedIndex: number,
  ) {
    super(message);
    this.name = "PaymentExecutionError";
  }
}

const rejected = (e: unknown) => /reject|denied|cancel/i.test(e instanceof Error ? e.message : String(e));

async function supportsAtomicBatch(wallet: WalletClient, account: Address, chainId: number): Promise<boolean> {
  try {
    const caps = (await wallet.getCapabilities({ account, chainId })) as { atomic?: { status?: string } } | undefined;
    return caps?.atomic?.status === "supported" || caps?.atomic?.status === "ready";
  } catch {
    return false;
  }
}

/**
 * Execute a payment plan with the user's wallet. Uses an atomic EIP-5792 batch when the wallet
 * supports one (one confirmation, all-or-nothing); otherwise sends each call in order and waits
 * for it to confirm before sending the next.
 */
export async function executePlan(args: {
  wallet: WalletClient;
  client: PublicClient;
  account: Address | Account;
  chain: Chain;
  plan: PaymentPlan;
  onProgress?: (p: ExecutionProgress) => void;
  allowBatch?: boolean;
}): Promise<{ mode: ExecutionMode; hashes: Hex[] }> {
  const { wallet, client, account, chain, plan, onProgress, allowBatch = true } = args;
  const address = typeof account === "string" ? account : account.address;

  if (allowBatch && plan.calls.length > 1 && (await supportsAtomicBatch(wallet, address, chain.id))) {
    onProgress?.({ mode: "batch", index: -1, phase: "awaiting-signature" });
    const { id } = await wallet.sendCalls({ account, chain, forceAtomic: true, calls: plan.calls.map((c) => ({ to: c.to, value: c.value, data: c.data })) });
    onProgress?.({ mode: "batch", index: -1, phase: "submitted" });
    const status = await wallet.waitForCallsStatus({ id, timeout: 120_000 });
    const hashes = (status.receipts ?? []).map((r) => r.transactionHash);
    if (status.status !== "success") throw new PaymentExecutionError("The batched payment failed on-chain", [], 0);
    onProgress?.({ mode: "batch", index: -1, phase: "confirmed", hash: hashes.at(-1) });
    return { mode: "batch", hashes };
  }

  const hashes: Hex[] = [];
  for (const [index, call] of plan.calls.entries()) {
    onProgress?.({ mode: "sequential", index, phase: "awaiting-signature" });
    let hash: Hex;
    try {
      hash = await wallet.sendTransaction({ account, chain, to: call.to, value: call.value, data: call.data });
    } catch (e) {
      throw new PaymentExecutionError(rejected(e) ? "Transaction was rejected in the wallet" : (e as Error).message.split("\n")[0]!, hashes, index);
    }
    onProgress?.({ mode: "sequential", index, phase: "submitted", hash });
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new PaymentExecutionError(`Transaction ${index + 1} reverted`, hashes, index);
    hashes.push(hash);
    onProgress?.({ mode: "sequential", index, phase: "confirmed", hash });
  }
  return { mode: "sequential", hashes };
}
