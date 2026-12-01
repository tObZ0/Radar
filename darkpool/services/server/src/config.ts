import { readFileSync, existsSync } from "node:fs";
import { parseDeployment, type Deployment, elysium, elysiumTestnet, localDev } from "@darkpool/chain";
import type { Chain, Hex } from "viem";

export interface BaseConfig {
  databaseUrl: string;
  rpcUrl: string;
  chain: Chain;
  deployment: Deployment;
}

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

export function chainFor(id: number): Chain {
  if (id === elysium.id) return elysium;
  if (id === elysiumTestnet.id) return elysiumTestnet;
  if (id === localDev.id) return localDev;
  throw new Error(`unsupported chain ${id}`);
}

/** Deployment from DEPLOYMENT_FILE (written by contracts/script/Deploy.s.sol). */
export function loadDeployment(): Deployment {
  const file = process.env.DEPLOYMENT_FILE ?? new URL(`../../../contracts/deployments/${req("CHAIN_ID")}.json`, import.meta.url).pathname;
  if (!existsSync(file)) throw new Error(`deployment file not found: ${file}. Deploy the contracts first.`);
  return parseDeployment(JSON.parse(readFileSync(file, "utf8")));
}

export function baseConfig(): BaseConfig {
  const deployment = loadDeployment();
  const chain = chainFor(deployment.chainId);
  return {
    databaseUrl: process.env.DATABASE_URL ?? "postgres://darkpool:darkpool@127.0.0.1:5432/darkpool",
    rpcUrl: process.env.RPC_URL ?? chain.rpcUrls.default.http[0]!,
    chain,
    deployment,
  };
}

export const env = {
  req,
  hex32: (name: string): Hex => {
    const v = req(name);
    if (!/^0x[0-9a-fA-F]{64}$/.test(v)) throw new Error(`${name} must be 0x-prefixed 32-byte hex`);
    return v as Hex;
  },
  int: (name: string, d: number) => {
    const v = process.env[name];
    return v ? Number.parseInt(v, 10) : d;
  },
};
