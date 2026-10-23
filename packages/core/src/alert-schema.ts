import { z } from "zod";

/** Per-type alert rule parameters, shared by the API (validation) and the worker (evaluation). */
export const alertParamSchemas = {
  WALLET_TRANSFER: z.object({
    minUsd: z.number().nonnegative().optional(),
    minAmount: z.string().regex(/^\d+(\.\d+)?$/).optional(),
    token: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
    direction: z.enum(["in", "out", "any"]).default("any"),
  }),
  LARGE_SWAP: z.object({ minUsd: z.number().positive() }),
  LIQUIDITY_REMOVAL: z.object({ minUsd: z.number().nonnegative().default(0) }),
  NEW_CONTRACT: z.object({}),
  OWNERSHIP_CHANGE: z.object({}),
  PRICE_MOVE: z.object({ pct: z.number().positive().max(10_000), windowMin: z.number().int().min(5).max(10_080).default(60) }),
  HOLDER_CONCENTRATION: z.object({ top10ChangePct: z.number().positive().max(100) }),
} as const;

export type AlertTypeName = keyof typeof alertParamSchemas;
export const ALERT_TYPES = Object.keys(alertParamSchemas) as AlertTypeName[];

export const ALERT_TYPE_INFO: Record<AlertTypeName, { label: string; target: string; description: string }> = {
  WALLET_TRANSFER: { label: "Wallet transfer", target: "Wallet address", description: "ERC-20 transfers into or out of a wallet, optionally above a size." },
  LARGE_SWAP: { label: "Large swap", target: "Token or pool address", description: "Indexed DEX swaps whose USD value exceeds a threshold." },
  LIQUIDITY_REMOVAL: { label: "Liquidity removal", target: "Token or pool address", description: "Burn (remove liquidity) events on indexed pools." },
  NEW_CONTRACT: { label: "New contract by deployer", target: "Deployer address", description: "Contracts created by a watched address (explorer data)." },
  OWNERSHIP_CHANGE: { label: "Ownership change", target: "Contract address", description: "OwnershipTransferred events emitted by a contract." },
  PRICE_MOVE: { label: "Price movement", target: "Token address", description: "DEX spot price moves by more than a percentage within a window." },
  HOLDER_CONCENTRATION: { label: "Holder concentration", target: "Token address", description: "Top-10 holder share changes by more than N percentage points." },
};
