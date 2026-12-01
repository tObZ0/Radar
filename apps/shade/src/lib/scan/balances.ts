import type { Address, PublicClient } from "viem";
import { erc20Abi } from "@shade/stealth";
import type { OwnedPayment } from "./scanner";

export interface StealthHolding {
  stealthAddress: Address;
  native: bigint;
  tokens: { token: Address; balance: bigint }[];
  payments: OwnedPayment[];
  /** Holds tokens, or more native currency than a sweep would cost. Below that it is dust. */
  sweepable: boolean;
}

/**
 * Live balances of every stealth address the identity owns: native, plus every ERC-20 named in
 * any of its announcements. Balances, not announced amounts, decide what is collectable.
 */
export async function loadHoldings(
  client: Pick<PublicClient, "getBalance" | "readContract">,
  payments: OwnedPayment[],
  opts: { extraTokens?: Address[]; dustThreshold?: bigint } = {},
): Promise<StealthHolding[]> {
  const extraTokens = opts.extraTokens ?? [];
  const dust = opts.dustThreshold ?? 0n;
  const byAddress = new Map<string, OwnedPayment[]>();
  for (const p of payments) byAddress.set(p.stealthAddress.toLowerCase(), [...(byAddress.get(p.stealthAddress.toLowerCase()) ?? []), p]);
  return Promise.all(
    [...byAddress.values()].map(async (ps) => {
      const stealthAddress = ps[0]!.stealthAddress;
      const tokenSet = new Set<string>([...ps.flatMap((p) => (p.decoded.kind === "erc20" && p.decoded.token ? [p.decoded.token.toLowerCase()] : [])), ...extraTokens.map((t) => t.toLowerCase())]);
      const [native, ...tokens] = await Promise.all([
        client.getBalance({ address: stealthAddress }),
        ...[...tokenSet].map(async (t) => ({
          token: t as Address,
          balance: (await client.readContract({ address: t as Address, abi: erc20Abi, functionName: "balanceOf", args: [stealthAddress] }).catch(() => 0n)) as bigint,
        })),
      ]);
      const t = tokens as { token: Address; balance: bigint }[];
      return { stealthAddress, native: native as bigint, tokens: t, payments: ps, sweepable: (native as bigint) > dust || t.some((x) => x.balance > 0n) };
    }),
  );
}
