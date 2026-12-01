import { encodeFunctionData, type Address, type Hex } from "viem";
import {
  SCHEME_ID_SECP256K1,
  encodeMetadata,
  erc20Abi,
  erc5564AnnouncerAbi,
  generateStealthAddress,
  invoiceTag,
  type Asset,
  type GeneratedStealthAddress,
  type MetaAddress,
  type PaymentReceipt,
} from "@shade/stealth";

export type CallKind = "native-transfer" | "token-transfer" | "gas-stipend" | "announce";

export interface PaymentCall {
  kind: CallKind;
  to: Address;
  value: bigint;
  data?: Hex;
}

export interface PaymentPlan {
  chainId: number;
  asset: Asset;
  amount: bigint;
  stipend: bigint;
  stealth: GeneratedStealthAddress;
  metadata: Hex;
  calls: PaymentCall[];
  receipt: PaymentReceipt;
  invoiceId?: Hex;
}

/**
 * Build every call of a private payment. Value moves first and the announcement goes last,
 * so an announcement never exists for a payment that failed. If only the announcement fails,
 * the receipt still lets the recipient find and collect the funds.
 */
export function buildPaymentPlan(args: {
  chainId: number;
  meta: MetaAddress;
  asset: Asset;
  amount: bigint;
  announcer: Address;
  /** HYPE sent along with token payments so the recipient can pay gas to collect. */
  stipend?: bigint;
  invoiceId?: Hex;
  ephemeralPrivateKey?: Hex;
}): PaymentPlan {
  const { chainId, meta, asset, amount, announcer, invoiceId } = args;
  if (amount <= 0n) throw new Error("Amount must be greater than zero");
  const stipend = asset.kind === "erc20" ? (args.stipend ?? 0n) : 0n;
  if (stipend < 0n) throw new Error("Gas allowance cannot be negative");

  const stealth = generateStealthAddress(meta, args.ephemeralPrivateKey);
  const metadata = encodeMetadata({
    viewTag: stealth.viewTag,
    asset,
    amount,
    invoiceTag: invoiceId ? invoiceTag(stealth.sharedSecretHash, invoiceId) : undefined,
  });

  const calls: PaymentCall[] = [];
  if (asset.kind === "native") {
    calls.push({ kind: "native-transfer", to: stealth.stealthAddress, value: amount });
  } else {
    calls.push({ kind: "token-transfer", to: asset.token, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [stealth.stealthAddress, amount] }) });
    if (stipend > 0n) calls.push({ kind: "gas-stipend", to: stealth.stealthAddress, value: stipend });
  }
  calls.push({
    kind: "announce",
    to: announcer,
    value: 0n,
    data: encodeFunctionData({ abi: erc5564AnnouncerAbi, functionName: "announce", args: [SCHEME_ID_SECP256K1, stealth.stealthAddress, stealth.ephemeralPublicKey, metadata] }),
  });

  return {
    chainId,
    asset,
    amount,
    stipend,
    stealth,
    metadata,
    calls,
    receipt: { chainId, stealthAddress: stealth.stealthAddress, ephemeralPublicKey: stealth.ephemeralPublicKey },
    invoiceId,
  };
}

export const callLabel: Record<CallKind, string> = {
  "native-transfer": "Send to one-time address",
  "token-transfer": "Transfer tokens",
  "gas-stipend": "Attach gas allowance",
  announce: "Announce payment",
};
