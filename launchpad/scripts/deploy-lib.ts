// Deploys the full contract set through any viem wallet client. Used by scripts/deploy.ts and the tests.
import { readFileSync } from "node:fs";
import { parseEther, toHex, type Abi, type Address, type Hex, type PublicClient, type WalletClient, type Account, type Chain } from "viem";
import { factoryAbi } from "../src/lib/abi.ts";

const root = new URL("../", import.meta.url);
export function artifact(path: string): { abi: Abi; bytecode: Hex } {
  const j = JSON.parse(readFileSync(new URL(path, root), "utf8"));
  return { abi: j.abi, bytecode: (j.bytecode.startsWith("0x") ? j.bytecode : `0x${j.bytecode}`) as Hex };
}
export const own = (file: string, name = file.split("/").pop()!) => artifact(`.hardhat/artifacts/contracts/${file}.sol/${name}.json`);

/** Native ML-DSA-65 verifier on X Layer. */
export const XLAYER_MLDSA65: Address = "0x786c617965720000000000000000000000000100";

export interface QuoteConfig { symbol: string; name: string; address: Address; target: string; native: boolean; mock: boolean }
export interface Deployment {
  chainId: number; startBlock: number; verifier: Address; verifierKind: "native-precompile" | "solidity";
  gate: Address; factory: Address; tokenImpl: Address; treasury: Address;
  wokb: Address; v2Factory: Address; v2Router: Address; quotes: QuoteConfig[];
}
export interface DeployOptions {
  publicKey: Uint8Array; treasury?: Address; usePrecompile: boolean;
  existing?: { wokb?: Address; v2Factory?: Address; v2Router?: Address };
  /** Real pricing tokens to list. When empty, mock stocks are deployed. */
  stocks?: { symbol: string; name: string; address: Address; target: string }[];
  okbTarget?: string; stockTarget?: string; platformTaxShareBps?: number; log?: (m: string) => void;
}

export async function deployAll(pub: PublicClient, wallet: WalletClient, account: Account | Address, chain: Chain | null, o: DeployOptions): Promise<Deployment> {
  const log = o.log ?? (() => {});
  const me = typeof account === "string" ? account : account.address;
  const deploy = async (label: string, a: { abi: Abi; bytecode: Hex }, args: unknown[] = []): Promise<Address> => {
    const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, account, chain });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success" || !r.contractAddress) throw new Error(`Deploying ${label} failed`);
    log(`${label.padEnd(22)} ${r.contractAddress}`);
    return r.contractAddress;
  };
  const call = async (functionName: string, args: unknown[], address: Address, abi: Abi) => {
    const r = await pub.waitForTransactionReceipt({ hash: await wallet.writeContract({ address, abi, functionName, args, account, chain }) });
    if (r.status !== "success") throw new Error(`${functionName} failed`);
  };

  const startBlock = Number(await pub.getBlockNumber());
  const v2c = "node_modules/@uniswap/v2-core/build/", v2p = "node_modules/@uniswap/v2-periphery/build/";
  const { wokb: w, v2Factory: f, v2Router: r } = o.existing ?? {};
  if ((f || r) && !(w && f && r)) throw new Error("Set WOKB, V2 factory and V2 router together, or none of them");
  const wokb = w ?? (await deploy("Wrapped OKB (test)", artifact(`${v2p}WETH9.json`)));
  const v2Factory = f ?? (await deploy("Uniswap V2 factory", artifact(`${v2c}UniswapV2Factory.json`), [me]));
  const v2Router = r ?? (await deploy("Uniswap V2 router", artifact(`${v2p}UniswapV2Router02.json`), [v2Factory, wokb]));

  const verifier = o.usePrecompile ? XLAYER_MLDSA65 : await deploy("ML-DSA-65 verifier", own("pq/MLDSA65Verifier"));
  const gate = await deploy("Permit gate", own("pq/PermitGate"), [me, verifier, toHex(o.publicKey)]);
  const treasury = o.treasury ?? me;
  const factory = await deploy("Launch factory", own("LaunchFactory"), [me, gate, v2Factory, wokb, treasury, o.platformTaxShareBps ?? 1000]);
  const tokenImpl = await deploy("Token template", own("LaunchToken"));
  const curve = await deploy("Curve template", own("CurveMarket"), [factory]);
  const fair = await deploy("Fair Launch template", own("FairMarket"), [factory]);
  const dist = await deploy("Dividend template", own("DividendDistributor"), [factory]);
  await call("setFactory", [factory], gate, own("pq/PermitGate").abi);
  await call("setImplementations", [tokenImpl, curve, fair, dist], factory, factoryAbi as Abi);

  const quotes: QuoteConfig[] = [{ symbol: "OKB", name: "OKB", address: wokb, target: o.okbTarget ?? "300", native: true, mock: false }];
  if (o.stocks?.length) quotes.push(...o.stocks.map((s) => ({ ...s, native: false, mock: false })));
  else for (const [symbol, name] of [["NVDAx", "NVIDIA xStock (test token)"], ["TSLAx", "Tesla xStock (test token)"], ["SPYx", "S&P 500 xStock (test token)"]]) {
    quotes.push({ symbol, name, address: await deploy(`${symbol} test token`, own("test/MockStock"), [name, symbol]), target: o.stockTarget ?? "150", native: false, mock: true });
  }
  for (const q of quotes) await call("setQuote", [q.address, parseEther(q.target)], factory, factoryAbi as Abi);
  return { chainId: await pub.getChainId(), startBlock, verifier, verifierKind: o.usePrecompile ? "native-precompile" : "solidity", gate, factory, tokenImpl, treasury, wokb, v2Factory, v2Router, quotes };
}
