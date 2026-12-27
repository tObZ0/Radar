import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getAddress, isHex, parseEther, toHex, type Address, type Hex } from "viem";
import { keysFromSeed, type PermitDomain } from "@/lib/permit";
import type { PublicConfig, QuoteInfo } from "@/lib/types";
import { getDb, kvOnce } from "./db";

interface DeploymentFile {
  chainId: number; startBlock: number; verifierKind: "native-precompile" | "solidity"; verifier: Address; gate: Address; factory: Address; tokenImpl: Address;
  wokb: Address; v2Factory: Address; v2Router: Address; quotes: { symbol: string; name: string; address: Address; target: string; native: boolean; mock: boolean }[];
}
const NETWORKS: Record<number, { name: string; rpcUrl: string; explorerUrl: string | null }> = {
  1952: { name: "X Layer Testnet", rpcUrl: "https://testrpc.xlayer.tech/terigon", explorerUrl: "https://www.okx.com/web3/explorer/xlayer-test" },
  31337: { name: "Local chain", rpcUrl: "http://127.0.0.1:8545", explorerUrl: null },
};

// Demo mode has no contracts. These placeholder addresses only separate its permit domain.
const demoAddress = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);
const DEMO: DeploymentFile = {
  chainId: 1952, startBlock: 0, verifierKind: "solidity", verifier: demoAddress(0xd0), gate: demoAddress(0xd1), factory: demoAddress(0xd2), tokenImpl: demoAddress(0xd3),
  wokb: demoAddress(0xe0), v2Factory: demoAddress(0xd4), v2Router: demoAddress(0xd5),
  quotes: [
    { symbol: "OKB", name: "OKB", address: demoAddress(0xe0), target: "300", native: true, mock: true },
    { symbol: "NVDAx", name: "NVIDIA xStock", address: demoAddress(0xe1), target: "150", native: false, mock: true },
    { symbol: "TSLAx", name: "Tesla xStock", address: demoAddress(0xe2), target: "90", native: false, mock: true },
    { symbol: "SPYx", name: "S&P 500 xStock", address: demoAddress(0xe3), target: "45", native: false, mock: true },
  ],
};
// Round placeholder rates, used so demo tokens priced in different assets can be sorted together.
const DEMO_RATES: Record<string, number> = { OKB: 100, NVDAx: 200, TSLAx: 300, SPYx: 600 };

export const isDemo = () => (process.env.CHAIN_MODE || "demo") !== "chain";
export const PLATFORM_TAX_BPS = 1000;

let cached: PublicConfig | undefined;
export function getConfig(): PublicConfig {
  if (cached) return cached;
  const demo = isDemo();
  let d = DEMO;
  if (!demo) {
    const inline = process.env.DEPLOYMENT_JSON;
    const file = resolve(process.cwd(), "deployments", `${(process.env.DEPLOYMENT || "local").replace(/[^a-z0-9-]/gi, "")}.json`);
    if (!inline && !existsSync(file)) throw new Error(`CHAIN_MODE=chain needs a deployment. ${file} does not exist; run "npm run chain:deploy" or set DEPLOYMENT_JSON.`);
    d = JSON.parse(inline || readFileSync(file, "utf8")) as DeploymentFile;
    if (d.chainId === 196) throw new Error("This build does not support X Layer mainnet.");
  }
  const net = NETWORKS[d.chainId] ?? { name: `Chain ${d.chainId}`, rpcUrl: "", explorerUrl: null };
  let rates: Record<string, number> = demo ? DEMO_RATES : {};
  if (!demo && process.env.QUOTE_USD_RATES) rates = JSON.parse(process.env.QUOTE_USD_RATES) as Record<string, number>;
  const quotes: QuoteInfo[] = d.quotes.map((q) => ({
    ...q, address: getAddress(q.address), target: parseEther(q.target).toString(), kind: q.native ? "okb" : "xstock",
    usdRate: Number.isFinite(rates[q.symbol]) && rates[q.symbol] > 0 ? rates[q.symbol] : null,
  }));
  cached = {
    mode: demo ? "demo" : "chain", chainId: d.chainId, chainName: net.name,
    // Browser-facing RPC. Keep keyed endpoints in RPC_URL, which stays on the server.
    rpcUrl: process.env.PUBLIC_RPC_URL || net.rpcUrl, explorerUrl: demo ? null : (process.env.EXPLORER_URL || net.explorerUrl),
    gate: d.gate, factory: d.factory, tokenImpl: d.tokenImpl, router: d.v2Router, wokb: d.wokb,
    verifierKind: demo ? "in-app" : d.verifierKind, verifier: d.verifier, startBlock: d.startBlock,
    quotes, aiEnabled: !!process.env.ANTHROPIC_API_KEY, platformTaxBps: PLATFORM_TAX_BPS,
  };
  return cached;
}
export const serverRpcUrl = () => process.env.RPC_URL || getConfig().rpcUrl;
export const permitDomain = (): PermitDomain => { const c = getConfig(); return { chainId: c.chainId, gate: c.gate, factory: c.factory }; };
export const quoteBySymbol = (s: string) => getConfig().quotes.find((q) => q.symbol === s);
export const quoteByAddress = (a: string) => getConfig().quotes.find((q) => q.address.toLowerCase() === a.toLowerCase());

const g = globalThis as unknown as { __permitKeys?: ReturnType<typeof keysFromSeed> };
export async function permitKeys() {
  if (g.__permitKeys) return g.__permitKeys;
  let seed = process.env.PERMIT_SIGNING_SEED as Hex | undefined;
  if (!seed) {
    if (!isDemo()) throw new Error("PERMIT_SIGNING_SEED is not set. Run: npm run permit:keygen");
    seed = (await kvOnce(await getDb(), "demo_permit_seed", () => toHex(randomBytes(32)))) as Hex;
  }
  if (!isHex(seed) || seed.length !== 66) throw new Error("PERMIT_SIGNING_SEED must be 0x followed by 64 hex characters");
  return (g.__permitKeys = keysFromSeed(seed));
}
