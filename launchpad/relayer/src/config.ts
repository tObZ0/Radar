import { readFileSync } from "node:fs";
import type { Address, Hex } from "viem";

export interface Deployment {
  chainId: number;
  startBlock: number;
  launchpad: Address;
  pools: Address[];
  verifier: Address;
  deployer: Address;
}

export interface RelayerConfig {
  rpcUrl: string;
  privateKey: Hex;
  deployment: Deployment;
  databaseUrl?: string;
  port: number;
  /** Required fee = simulated gas * gas price * (1 + margin). */
  feeMarginBps: bigint;
  minFeeWei: bigint;
  corsOrigin: string;
}

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

export function loadConfig(env = process.env): RelayerConfig {
  const deployment = JSON.parse(readFileSync(req("DEPLOYMENT_FILE"), "utf8")) as Deployment;
  return {
    rpcUrl: env.RPC_URL ?? "https://rpc.elysium.kinetiq.xyz",
    privateKey: req("RELAYER_PRIVATE_KEY") as Hex,
    deployment,
    databaseUrl: env.DATABASE_URL,
    port: Number(env.PORT ?? 8787),
    feeMarginBps: BigInt(env.FEE_MARGIN_BPS ?? 2000),
    minFeeWei: BigInt(env.MIN_FEE_WEI ?? 1_000_000_000_000_000n), // 0.001 HYPE
    corsOrigin: env.CORS_ORIGIN ?? "*",
  };
}
