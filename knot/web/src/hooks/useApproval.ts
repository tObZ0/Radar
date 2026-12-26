import { erc20Abi, type Address } from "viem";
import { useWriteContract } from "wagmi";
import { chain, deployment } from "../config";
import { useClient } from "./data";
import type { useTx } from "./useTx";

type Steps = Parameters<Parameters<ReturnType<typeof useTx>["run"]>[1]>[0];

/** Approves exactly the amount needed, only when the current allowance is too low. */
export function useApproval() {
  const client = useClient();
  const { writeContractAsync } = useWriteContract();
  return async (steps: Steps, account: Address, token: Address, symbol: string, amount: bigint) => {
    const c = { address: token, abi: erc20Abi } as const;
    const spender = deployment!.router;
    const allowance = await client.readContract({ ...c, functionName: "allowance", args: [account, spender] });
    if (allowance >= amount) return;
    steps.say(`Approve ${symbol} in your wallet…`);
    const hash = await writeContractAsync({ ...c, functionName: "approve", args: [spender, amount], chainId: chain.id });
    await steps.confirm(`Waiting for the ${symbol} approval…`, hash);
  };
}

export const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 20 * 60);
