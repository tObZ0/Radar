import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createPublicClient, createWalletClient, http, defineChain, getAddress, toHex, zeroHash, type Abi, type Address, type Hex } from "viem";
import { deployAll, type Deployment } from "../../scripts/deploy-lib.ts";
import { curveAbi, distributorAbi, factoryAbi, fairAbi, gateAbi, mockStockAbi, pairAbi, routerAbi, tokenAbi } from "../../src/lib/abi.ts";
import { hashTerms, KIND_INDEX, keysFromSeed, mineSalt, permitDigest, signDigest, type LaunchTerms } from "../../src/lib/permit.ts";
import type { Kind } from "../../src/lib/math.ts";

export const SEED = `0x${"11".repeat(32)}` as Hex;
export const keys = keysFromSeed(SEED);
export const FAR = 10n ** 12n;
export const DEAD = "0x000000000000000000000000000000000000dEaD" as Address;
export const chain = defineChain({ id: 31337, name: "local", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: ["http://localhost"] } } });

const freePort = () => new Promise<number>((res) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => res(port)); }); });

/** Starts a private anvil. The large block limit fits permit checks done in Solidity rather than by precompile. */
export async function startAnvil(port?: number) {
  port ??= await freePort();
  const child = spawn("node", ["node_modules/@foundry-rs/anvil/bin.mjs", "--port", String(port), "--chain-id", "31337", "--hardfork", "cancun", "--gas-limit", "100000000", "--silent"], { stdio: "ignore", detached: true });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i++) {
    try { await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' }); return { url, unref: () => child.unref(), stop: () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* already gone */ } } }; }
    catch { await new Promise((r) => setTimeout(r, 50)); }
  }
  child.kill(); throw new Error("anvil did not start");
}

export async function setup() {
  const node = await startAnvil();
  node.unref(); process.on("exit", node.stop);
  const transport = http(node.url);
  const pub = createPublicClient({ chain, transport, pollingInterval: 5, cacheTime: 0 });
  const wallet = createWalletClient({ chain, transport });
  const accounts = (await wallet.getAddresses()).map((a) => getAddress(a));
  const [owner, creator, alice, bob, treasury] = accounts;
  const d: Deployment = await deployAll(pub as never, wallet as never, owner, chain, { publicKey: keys.publicKey, treasury, usePrecompile: false });

  const send = async (account: Address, address: Address, abi: unknown, functionName: string, args: unknown[] = [], value?: bigint) => {
    await pub.simulateContract({ account, address, abi: abi as Abi, functionName, args, value, gas: 60_000_000n });
    const hash = await wallet.writeContract({ account, address, abi: abi as Abi, functionName, args, value, gas: 60_000_000n });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error("reverted");
    return r;
  };
  const read = async <T>(address: Address, abi: unknown, functionName: string, args: unknown[] = []) =>
    (await pub.readContract({ address, abi: abi as Abi, functionName, args })) as T;

  let n = 1;
  async function terms(kind: Kind, over: Partial<LaunchTerms> = {}): Promise<LaunchTerms> {
    const { salt } = await mineSalt(d.factory, d.tokenImpl, over.creator ?? creator);
    const q = d.quotes[0];
    return {
      creator, kind: KIND_INDEX[kind], name: "Harbor Grid", symbol: "HRBR", metadataHash: zeroHash, quote: q.address, target: 300n * 10n ** 18n,
      buyTaxBps: kind === "taxed" ? 200 : 0, sellTaxBps: kind === "taxed" ? 400 : 0, maxSharesPerWallet: 0, salt, ...over,
    };
  }
  async function permitFor(t: LaunchTerms, o: { permitId?: Hex; expiresAt?: bigint; secretKey?: Uint8Array } = {}) {
    const permitId = o.permitId ?? toHex(n++, { size: 32 });
    const expiresAt = o.expiresAt ?? (await pub.getBlock()).timestamp + 900n;
    const digest = permitDigest({ chainId: 31337, gate: d.gate, factory: d.factory }, hashTerms(t), permitId, expiresAt);
    return { permitId, expiresAt, signature: signDigest(digest, o.secretKey ?? keys.secretKey) };
  }
  async function launch(kind: Kind, over: Partial<LaunchTerms> = {}) {
    const t = await terms(kind, over);
    const receipt = await send(t.creator, d.factory, factoryAbi, "createLaunch", [t, await permitFor(t)]);
    const token = await read<Address>(d.factory, factoryAbi, "predictToken", [t.creator, t.salt]);
    const market = await read<Address>(d.factory, factoryAbi, "marketOf", [token]);
    const abi = kind === "fair" ? fairAbi : curveAbi;
    const pair = await read<Address>(market, abi, "pair");
    const distributor = await read<Address>(market, abi, "distributor");
    return { t, token, market, pair, distributor, abi, receipt };
  }
  const bal = (token: Address, who: Address) => read<bigint>(token, tokenAbi, "balanceOf", [who]);
  return { pub, wallet, d, owner, creator, alice, bob, treasury, accounts, send, read, terms, permitFor, launch, bal };
}
export { curveAbi, distributorAbi, factoryAbi, fairAbi, gateAbi, mockStockAbi, pairAbi, routerAbi, tokenAbi };
