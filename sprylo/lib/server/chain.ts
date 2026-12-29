import "server-only";
import { createPublicClient, erc20Abi, getAddress, http, parseAbi, zeroAddress, type Hex } from "viem";
import { robinhood } from "viem/chains";
import { shortAddress } from "../config";
import { ApiError } from "./http";

/**
 * Pons factories that record who launched a token: v3, used for launches now, and v2 before it.
 * https://docs.ponsfamily.com/v3/reading-state and https://docs.ponsfamily.com/developers/contracts
 */
const FACTORIES = ["0x134216dE473810945cD63d6c874e7a5c42E64ced", "0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e"] as const;
const factoryAbi = parseAbi([
  "struct LaunchedToken { address token; address curve; address deployer; address creatorFeeRecipient; address pairToken; uint256 graduationThreshold; uint24 poolFee; int24 tickSpacing; uint16 creatorTaxBps; bool buybackEnabled; uint8 phase; uint256 sweptQuote; uint256 sweptTokens; uint256 sweptAt; bool exists; }",
  "function getLaunchedToken(address token) view returns (LaunchedToken)",
]);
export const verificationOn = () => process.env.ONCHAIN_VERIFICATION !== "off";
const NO_ANSWER = "Robinhood Chain did not answer, so the address could not be checked. Try again in a minute.";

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
  if (!verificationOn()) return address;

  const rpc = client();
  let code: string | undefined;
  try {
    code = await rpc.getCode({ address });
  } catch (e) {
    console.error("[chain]", e instanceof Error ? e.message.split("\n")[0] : e);
    throw new ApiError(503, NO_ANSWER);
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

/** The wallets Pons records as the token's creator: the one that launched it and the one that earns its fees. */
export async function launchWallets(address: string): Promise<string[]> {
  const rpc = client();
  const records = await Promise.all(FACTORIES.map((factory) =>
    rpc.readContract({ address: factory, abi: factoryAbi, functionName: "getLaunchedToken", args: [address as Hex] }))).catch((e) => {
    console.error("[chain]", e instanceof Error ? e.message.split("\n")[0] : e);
    throw new ApiError(503, NO_ANSWER);
  });
  const found = records.find((r) => r.exists);
  if (!found) throw new ApiError(422, "Pons has no record of launching that token. Sprylo only lists tokens launched on Pons.");
  return [...new Set([found.deployer, found.creatorFeeRecipient])].filter((a) => a !== zeroAddress);
}

export function requireLaunchWallet(wallet: string, owners: string[]) {
  if (owners.some((o) => o.toLowerCase() === wallet.toLowerCase())) return;
  throw new ApiError(403, `That token was launched by ${owners.map(shortAddress).join(" or ")}, but you connected ${shortAddress(wallet)}. Switch to the wallet you launched with.`);
}

/** Works for ordinary wallets and for smart-contract wallets. */
export async function signedBy(wallet: string, message: string, signature: string): Promise<boolean> {
  return client().verifyMessage({ address: wallet as Hex, message, signature: signature as Hex }).catch((e) => {
    console.error("[chain]", e instanceof Error ? e.message.split("\n")[0] : e);
    throw new ApiError(503, NO_ANSWER);
  });
}

let cached: { at: number; online: boolean } | undefined;
export async function chainOnline(): Promise<boolean> {
  if (cached && Date.now() - cached.at < 30_000) return cached.online;
  const online = await client().getChainId().then((id) => id === robinhood.id, () => false);
  cached = { at: Date.now(), online };
  return online;
}
