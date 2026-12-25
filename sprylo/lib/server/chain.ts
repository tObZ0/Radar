import "server-only";
import { createPublicClient, erc20Abi, getAddress, http } from "viem";
import { robinhood } from "viem/chains";
import { ApiError } from "./http";

const client = () => createPublicClient({
  chain: robinhood,
  transport: http(process.env.ROBINHOOD_RPC_URL || undefined, { timeout: 10_000, retryCount: 1 }),
});

/**
 * Checks that the pasted address is a token on Robinhood Chain with the draft's
 * name and ticker. Returns the checksummed address.
 */
export async function verifyToken(raw: string, name: string, ticker: string): Promise<string> {
  const address = getAddress(raw.toLowerCase());
  if (process.env.ONCHAIN_VERIFICATION === "off") return address;

  const rpc = client();
  let code: string | undefined;
  try {
    code = await rpc.getCode({ address });
  } catch (e) {
    console.error("[chain]", e instanceof Error ? e.message.split("\n")[0] : e);
    throw new ApiError(503, "Robinhood Chain did not answer, so the address could not be checked. Try again in a minute.");
  }
  if (!code || code === "0x") {
    throw new ApiError(422, "There is no contract at that address on Robinhood Chain. Copy the token's contract address from Pons.");
  }
  const [onName, onSymbol] = await Promise.all([
    rpc.readContract({ address, abi: erc20Abi, functionName: "name" }),
    rpc.readContract({ address, abi: erc20Abi, functionName: "symbol" }),
  ]).catch(() => {
    throw new ApiError(422, "That contract does not look like a token. Copy the token's contract address from Pons.");
  });
  const same = (a: string, b: string) => a.trim().replace(/^\$/, "").toLowerCase() === b.trim().toLowerCase();
  if (!same(onSymbol, ticker) || !same(onName, name)) {
    throw new ApiError(422, `That contract is ${onName.slice(0, 40)} ($${onSymbol.slice(0, 16)}), but this draft is ${name} ($${ticker}). Check the address, or edit the draft to match.`);
  }
  return address;
}

let cached: { at: number; online: boolean } | undefined;
export async function chainOnline(): Promise<boolean> {
  if (cached && Date.now() - cached.at < 30_000) return cached.online;
  const online = await client().getChainId().then((id) => id === robinhood.id, () => false);
  cached = { at: Date.now(), online };
  return online;
}
