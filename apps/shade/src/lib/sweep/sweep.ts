import { createWalletClient, encodeFunctionData, getAddress, type Address, type Chain, type Hex, type PublicClient, type Transport } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { erc20Abi } from "@shade/stealth";

export interface SweepStep {
  kind: "token" | "native";
  token?: Address;
  amount: bigint;
  hash?: Hex;
  fee?: bigint;
}

export interface SweepResult {
  stealthAddress: Address;
  to: Address;
  steps: SweepStep[];
  /** Native left behind: refunded gas headroom that cannot be swept without a relayer. */
  dust: bigint;
}

export class SweepError extends Error {
  constructor(
    message: string,
    readonly steps: SweepStep[],
  ) {
    super(message);
    this.name = "SweepError";
  }
}

/** Fee parameters with little headroom: on Elysium unused headroom is refunded to the stealth address as dust. */
export async function sweepFees(client: Pick<PublicClient, "estimateFeesPerGas">) {
  const f = await client.estimateFeesPerGas();
  const maxPriorityFeePerGas = f.maxPriorityFeePerGas ?? 0n;
  return { maxFeePerGas: f.maxFeePerGas ?? f.gasPrice!, maxPriorityFeePerGas };
}

/** What a native-only sweep would deliver (for previews). */
export async function quoteNativeSweep(client: PublicClient, from: Address, to: Address) {
  const [balance, gas, fees] = await Promise.all([client.getBalance({ address: from }), client.estimateGas({ account: from, to, value: 1n }), sweepFees(client)]);
  const maxFee = gas * fees.maxFeePerGas;
  return { balance, gas, maxFee, deliverable: balance > maxFee ? balance - maxFee : 0n };
}

/**
 * Move everything at a stealth address to `to`, signing locally with the stealth private key.
 * Tokens go first (their gas is paid from the native balance), then the remaining native
 * balance minus exactly gasLimit × maxFeePerGas.
 */
export async function sweepStealthAddress(args: {
  client: PublicClient;
  transport: Transport;
  chain: Chain;
  stealthPrivateKey: Hex;
  to: Address;
  tokens?: Address[];
  onStep?: (s: SweepStep) => void;
}): Promise<SweepResult> {
  const { client, chain, to } = args;
  const account = privateKeyToAccount(args.stealthPrivateKey);
  const wallet = createWalletClient({ account, chain, transport: args.transport });
  const steps: SweepStep[] = [];
  const destination = getAddress(to);
  if (destination === account.address) throw new SweepError("Destination is the stealth address itself", steps);

  for (const token of args.tokens ?? []) {
    const amount = (await client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account.address] })) as bigint;
    if (amount === 0n) continue;
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [destination, amount] });
    try {
      const [gas, fees] = await Promise.all([client.estimateGas({ account, to: token, data }), sweepFees(client)]);
      const hash = await wallet.sendTransaction({ to: token, data, gas: (gas * 12n) / 10n, ...fees });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Token transfer reverted");
      const step: SweepStep = { kind: "token", token, amount, hash, fee: receipt.gasUsed * receipt.effectiveGasPrice };
      steps.push(step);
      args.onStep?.(step);
    } catch (e) {
      throw new SweepError(/insufficient funds/i.test(String(e)) ? "Not enough HYPE at this address to pay gas for the token transfer." : (e as Error).message.split("\n")[0]!, steps);
    }
  }

  const [balance, gas, fees] = await Promise.all([client.getBalance({ address: account.address }), client.estimateGas({ account, to: destination, value: 1n }), sweepFees(client)]);
  const reserve = gas * fees.maxFeePerGas;
  if (balance > reserve) {
    const amount = balance - reserve;
    try {
      const hash = await wallet.sendTransaction({ to: destination, value: amount, gas, ...fees });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Native transfer reverted");
      const step: SweepStep = { kind: "native", amount, hash, fee: receipt.gasUsed * receipt.effectiveGasPrice };
      steps.push(step);
      args.onStep?.(step);
    } catch (e) {
      throw new SweepError((e as Error).message.split("\n")[0]!, steps);
    }
  }
  const dust = await client.getBalance({ address: account.address });
  return { stealthAddress: account.address, to: destination, steps, dust };
}
