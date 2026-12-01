"use client";

import type { Address } from "viem";
import { useTokenInfo } from "@/hooks/use-token";
import { formatAmount, shortHex } from "@/lib/format";

/** Amount of an ERC-20 with its on-chain symbol and decimals. */
export function TokenAmount({ chainId, token, amount }: { chainId: number; token: Address; amount: bigint }) {
  const { data } = useTokenInfo(chainId, token);
  if (!data) return <span className="tabular">{amount.toString()} <span className="font-sans text-sm text-mist">{shortHex(token)}</span></span>;
  return (
    <span className="tabular">
      {formatAmount(amount, data.decimals)} <span className="font-sans text-sm text-mist">{data.symbol}</span>
    </span>
  );
}
