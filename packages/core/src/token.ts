import { getAddress, hexToString, trim, type Address, type PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { erc20Abi, erc20Bytes32Abi } from "./abis";
import { ProviderError, classifyRpcError } from "./errors";

export interface TokenMetadata {
  chainId: number;
  address: Address;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: string; // raw units
}

async function readString(client: PublicClient, address: Address, fn: "name" | "symbol"): Promise<string | null> {
  try {
    return await client.readContract({ address, abi: erc20Abi, functionName: fn });
  } catch {
    try {
      const raw = await client.readContract({ address, abi: erc20Bytes32Abi, functionName: fn });
      return hexToString(trim(raw, { dir: "right" })).replace(/\0/g, "") || null;
    } catch {
      return null;
    }
  }
}

/**
 * Read ERC-20 metadata directly from the contract. Throws NOT_A_CONTRACT when
 * there is no bytecode and NOT_ERC20 when decimals/totalSupply can't be read.
 */
export async function getTokenMetadata(chain: ChainConfig, client: PublicClient, address: Address): Promise<TokenMetadata> {
  let code: string | undefined;
  try {
    code = await client.getCode({ address });
  } catch (e) {
    throw new ProviderError(classifyRpcError(e), `RPC error on ${chain.name}: ${(e as Error).message.split("\n")[0]}`, "rpc", e);
  }
  if (!code || code === "0x") throw new ProviderError("NOT_A_CONTRACT", `No contract deployed at ${address} on ${chain.name}`);
  let decimals: number;
  let totalSupply: bigint;
  try {
    [decimals, totalSupply] = await Promise.all([
      client.readContract({ address, abi: erc20Abi, functionName: "decimals" }),
      client.readContract({ address, abi: erc20Abi, functionName: "totalSupply" }),
    ]);
  } catch (e) {
    const code2 = classifyRpcError(e);
    if (code2 === "RATE_LIMITED" || code2 === "TIMEOUT") throw new ProviderError(code2, (e as Error).message.split("\n")[0]!, "rpc", e);
    throw new ProviderError("NOT_ERC20", `Contract at ${address} does not implement ERC-20 decimals()/totalSupply()`);
  }
  const [name, symbol] = await Promise.all([readString(client, address, "name"), readString(client, address, "symbol")]);
  return { chainId: chain.id, address: getAddress(address), name, symbol, decimals: Number(decimals), totalSupply: totalSupply.toString() };
}

export async function getTokenBalance(client: PublicClient, token: Address, holder: Address): Promise<bigint> {
  return client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [holder] });
}

/** Well-known burn sinks. Balances here are excluded from "supply outside burn addresses". */
export const BURN_ADDRESSES: Address[] = [
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dEaD",
];
