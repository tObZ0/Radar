import { z } from "zod";

/**
 * Public, build-time configuration. Every variable is optional: defaults are the values
 * published in viem's chain definitions and the deployments verified in @shade/stealth.
 *
 * Next.js only inlines NEXT_PUBLIC_* variables referenced literally, so each one is listed
 * explicitly below rather than read through a dynamic key.
 */
export const rawPublicEnv = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_DEFAULT_CHAIN_ID: process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID,
  NEXT_PUBLIC_ENABLE_TESTNET: process.env.NEXT_PUBLIC_ENABLE_TESTNET,

  NEXT_PUBLIC_ELYSIUM_RPC_URL: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL,
  NEXT_PUBLIC_ELYSIUM_EXPLORER_URL: process.env.NEXT_PUBLIC_ELYSIUM_EXPLORER_URL,
  NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS: process.env.NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS,
  NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK: process.env.NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK,
  NEXT_PUBLIC_ELYSIUM_REGISTRY_ADDRESS: process.env.NEXT_PUBLIC_ELYSIUM_REGISTRY_ADDRESS,
  NEXT_PUBLIC_ELYSIUM_REGISTRY_START_BLOCK: process.env.NEXT_PUBLIC_ELYSIUM_REGISTRY_START_BLOCK,

  NEXT_PUBLIC_ELYSIUM_TESTNET_RPC_URL: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_RPC_URL,
  NEXT_PUBLIC_ELYSIUM_TESTNET_EXPLORER_URL: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_EXPLORER_URL,
  NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_ADDRESS: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_ADDRESS,
  NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_START_BLOCK: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_START_BLOCK,
  NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_ADDRESS: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_ADDRESS,
  NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_START_BLOCK: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_START_BLOCK,

  NEXT_PUBLIC_LOCAL_RPC_URL: process.env.NEXT_PUBLIC_LOCAL_RPC_URL,
  NEXT_PUBLIC_LOCAL_CHAIN_ID: process.env.NEXT_PUBLIC_LOCAL_CHAIN_ID,
  NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS: process.env.NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS,
  NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS: process.env.NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS,
} as const;

const empty = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const opt = <T extends z.ZodTypeAny>(s: T) => z.preprocess(empty, s.optional());

const url = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//.test(u), "must be an http(s) URL")
  .transform((u) => u.replace(/\/+$/, ""));
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "must be a 20-byte hex address") as unknown as z.ZodType<`0x${string}`>;
const block = z.string().regex(/^\d+$/, "must be a non-negative integer").transform((v) => BigInt(v));
const chainId = z.string().regex(/^\d+$/).transform((v) => Number(v));
const bool = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: opt(url),
  NEXT_PUBLIC_DEFAULT_CHAIN_ID: opt(chainId),
  NEXT_PUBLIC_ENABLE_TESTNET: opt(bool),

  NEXT_PUBLIC_ELYSIUM_RPC_URL: opt(url),
  NEXT_PUBLIC_ELYSIUM_EXPLORER_URL: opt(url),
  NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS: opt(address),
  NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK: opt(block),
  NEXT_PUBLIC_ELYSIUM_REGISTRY_ADDRESS: opt(address),
  NEXT_PUBLIC_ELYSIUM_REGISTRY_START_BLOCK: opt(block),

  NEXT_PUBLIC_ELYSIUM_TESTNET_RPC_URL: opt(url),
  NEXT_PUBLIC_ELYSIUM_TESTNET_EXPLORER_URL: opt(url),
  NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_ADDRESS: opt(address),
  NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_START_BLOCK: opt(block),
  NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_ADDRESS: opt(address),
  NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_START_BLOCK: opt(block),

  NEXT_PUBLIC_LOCAL_RPC_URL: opt(url),
  NEXT_PUBLIC_LOCAL_CHAIN_ID: opt(chainId),
  NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS: opt(address),
  NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS: opt(address),
});

export type PublicEnv = z.output<typeof publicEnvSchema>;

/** Parse and validate; throws one readable error listing every invalid variable. */
export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const res = publicEnvSchema.safeParse(raw);
  if (!res.success) {
    const lines = res.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid SHADE configuration:\n${lines.join("\n")}`);
  }
  return res.data;
}
