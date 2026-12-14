/**
 * Sealpay envelopes on Base (an Ethereum L2): the same idea as on Solana.
 *
 * The envelope is a one-time Ethereum account whose private key is the 32-byte seed
 * in the link. The sender's wallet funds it with USDC or ETH plus a small ETH gas
 * reserve, sized at sealing time from current Base fees. Opening signs, from the
 * envelope itself, a transfer of everything to the recipient, paying gas from the
 * reserve, so the recipient needs no ETH. A few cents' worth of ETH can stay behind
 * because Base charges an L1 data fee that is only known to within a margin.
 */
import {
  type Address, type Chain, type Hex, type PublicClient, createPublicClient, defineChain, encodeFunctionData, erc20Abi, formatUnits as fmt,
  http, isAddress, parseUnits, toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { estimateL1Fee } from "viem/op-stack";

export type EvmAsset = "USDC" | "ETH";
export const EVM_DECIMALS: Record<EvmAsset, number> = { USDC: 6, ETH: 18 };
export const EVM_MIN: Record<EvmAsset, string> = { USDC: "0.01", ETH: "0.0001" };

/** Gas for the opening transactions (generous: unused gas is never charged). */
const GAS_TOKEN_TRANSFER = 70_000n;
const GAS_SWEEP = 21_000n;
/** The reserve covers opening at up to this many times today's fees. */
const RESERVE_HEADROOM = 6n;
/** …and is never less than this (0.00002 ETH, a few cents). */
const RESERVE_FLOOR = 20_000_000_000_000n;

export function evmChain(id: number, rpc: string): Chain {
  if (id === base.id) return { ...base, rpcUrls: { default: { http: [rpc] } } };
  return defineChain({ id, name: `Local ${id}`, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
}

export const evmClient = (chain: Chain) => createPublicClient({ chain, transport: http(chain.rpcUrls.default.http[0]) });

/** The envelope's account. Any 32 random bytes are a valid key except with odds of ~2⁻¹²⁸. */
export const evmAccount = (seed: Uint8Array) => privateKeyToAccount(toHex(seed));

export function toEvmUnits(asset: EvmAsset, amount: string): bigint | null {
  if (!/^\s*\d+(\.\d+)?\s*$/.test(amount)) return null;
  const [, frac = ""] = amount.trim().split(".");
  if (frac.length > EVM_DECIMALS[asset]) return null;
  return parseUnits(amount.trim(), EVM_DECIMALS[asset]);
}

export function validateEvmAmount(asset: EvmAsset, amount: string): { ok: true; units: bigint } | { ok: false; error: string } {
  const units = toEvmUnits(asset, amount);
  if (units === null) return { ok: false, error: "Enter an amount like 25 or 0.5" };
  if (units < parseUnits(EVM_MIN[asset], EVM_DECIMALS[asset])) return { ok: false, error: `The smallest envelope is ${EVM_MIN[asset]} ${asset}` };
  return { ok: true, units };
}

export const formatEvm = (units: bigint, asset: EvmAsset, maxFrac = asset === "ETH" ? 5 : 2) => {
  const [w, f = ""] = fmt(units, EVM_DECIMALS[asset]).split(".");
  const frac = f.slice(0, maxFrac).replace(/0+$/, "");
  return `${BigInt(w).toLocaleString("en-US")}${frac ? "." + frac : ""}`;
};

/** Base's extra fee for posting a transaction's data to Ethereum. Zero on chains without one. */
async function l1Fee(client: PublicClient, tx: { account: Address; to: Address; data?: Hex; value?: bigint }): Promise<bigint> {
  try {
    return await estimateL1Fee(client as never, { ...tx, chain: client.chain } as never);
  } catch {
    return 0n;
  }
}

/** The ETH an envelope must carry so it can be opened even if fees rise several-fold. */
export async function gasReserve(client: PublicClient, asset: EvmAsset, usdc: Address): Promise<bigint> {
  const gasPrice = await client.getGasPrice();
  const probe = "0x000000000000000000000000000000000000dEaD" as Address;
  const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [probe, 1n] });
  const l1 = (asset === "USDC" ? await l1Fee(client, { account: probe, to: usdc, data }) : 0n) + (await l1Fee(client, { account: probe, to: probe, value: 1n }));
  const gas = (asset === "USDC" ? GAS_TOKEN_TRANSFER : 0n) + GAS_SWEEP;
  const need = (gas * gasPrice + l1) * RESERVE_HEADROOM;
  return need > RESERVE_FLOOR ? need : RESERVE_FLOOR;
}

/** What the sender's wallet sends: the gas reserve (ETH), then the amount. */
export function fundCalls(envelope: Address, asset: EvmAsset, units: bigint, reserve: bigint, usdc: Address) {
  if (asset === "ETH") return [{ to: envelope, value: units + reserve }];
  return [
    { to: envelope, value: reserve },
    { to: usdc, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [envelope, units] }) },
  ];
}

export type EvmState =
  | { status: "empty" }
  | { status: "sealed"; asset: EvmAsset; units: bigint; wei: bigint }
  | { status: "opened"; at?: number };

/**
 * Reads an envelope. ETH envelopes are told apart from a USDC envelope's bare gas
 * reserve by size: anything above the reserve floor's few cents counts as an amount.
 */
export async function readEvmEnvelope(client: PublicClient, envelope: Address, usdc: Address, asset?: EvmAsset): Promise<EvmState> {
  const [wei, tokens, nonce] = await Promise.all([
    client.getBalance({ address: envelope }),
    client.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [envelope] }).catch(() => 0n),
    client.getTransactionCount({ address: envelope }),
  ]);
  if (tokens > 0n) return { status: "sealed", asset: "USDC", units: tokens, wei };
  if (nonce > 0) return { status: "opened" };
  if (asset !== "USDC" && wei > 0n) return { status: "sealed", asset: "ETH", units: wei, wei };
  if (wei > 0n) return { status: "empty" }; // a USDC envelope whose reserve landed before its USDC
  return { status: "empty" };
}

export class AlreadyOpenedError extends Error {}

/**
 * Empties the envelope into `recipient`, the envelope paying all gas. Returns the hash
 * of the transaction that moved the money and what the recipient received.
 */
export async function openEvmEnvelope(client: PublicClient, seed: Uint8Array, recipient: Address, usdc: Address, sendRaw?: (signed: Hex) => Promise<Hex>) {
  if (!isAddress(recipient)) throw new Error("That isn't an Ethereum address.");
  const acct = evmAccount(seed);
  if (recipient.toLowerCase() === acct.address.toLowerCase()) throw new Error("That's the envelope's own address. Use your wallet address.");
  const st = await readEvmEnvelope(client, acct.address, usdc);
  if (st.status === "opened") throw new AlreadyOpenedError("This envelope has already been opened.");
  if (st.status !== "sealed") throw new Error("This envelope is empty.");

  const chainId = client.chain!.id;
  const gasPrice = ((await client.getGasPrice()) * 12n) / 10n; // a little over today's price so it lands promptly
  let nonce = await client.getTransactionCount({ address: acct.address, blockTag: "pending" });
  const send = async (tx: { to: Address; value: bigint; data?: Hex; gas: bigint }) => {
    const signed = await acct.signTransaction({ ...tx, gasPrice, nonce, chainId, type: "legacy" });
    try {
      const hash = sendRaw ? await sendRaw(signed) : await client.sendRawTransaction({ serializedTransaction: signed });
      nonce++;
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 90_000 });
      if (receipt.status !== "success") throw new Error("The network rejected the transaction.");
      return hash;
    } catch (e) {
      // Someone else opened it a moment earlier: their transaction took this nonce.
      if (/nonce too low|already known|replacement transaction underpriced|nonce has already been used/i.test(String((e as Error)?.message))) {
        throw new AlreadyOpenedError("This envelope has already been opened.");
      }
      throw e;
    }
  };

  let mainHash: Hex | undefined;
  let received = 0n;
  if (st.asset === "USDC") {
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, st.units] });
    mainHash = await send({ to: usdc, value: 0n, data, gas: GAS_TOKEN_TRANSFER });
    received = st.units;
  }
  // Sweep the ETH that's left, minus exactly the sweep's own gas and a margin on Base's L1 fee.
  const wei = await client.getBalance({ address: acct.address });
  const l1 = ((await l1Fee(client, { account: acct.address, to: recipient, value: 1n })) * 13n) / 10n;
  const value = wei - GAS_SWEEP * gasPrice - l1;
  if (value > 0n) {
    const h = await send({ to: recipient, value, gas: GAS_SWEEP });
    if (st.asset === "ETH") { mainHash = h; received = value; }
  } else if (st.asset === "ETH") {
    throw new Error("This envelope doesn't hold enough to cover the network fee.");
  }
  return { hash: mainHash!, asset: st.asset, units: received };
}
