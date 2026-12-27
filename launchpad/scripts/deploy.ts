// Deploys the contracts and writes deployments/<name>.json.
//   npm run chain:deploy               local anvil chain
//   npm run chain:deploy -- testnet    X Layer testnet (chain 1952)
import "./env.ts";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { concat, createPublicClient, createWalletClient, defineChain, formatEther, getAddress, http, isHex, toBytes, toHex, type Address, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { keysFromSeed, signDigest } from "../src/lib/permit.ts";
import { deployAll, XLAYER_MLDSA65 } from "./deploy-lib.ts";

const target = process.argv[2] ?? "local";
if (target !== "local" && target !== "testnet") throw new Error('Use "local" or "testnet". This project does not deploy to mainnet.');
const local = target === "local";
const env = process.env;
const rpc = env.RPC_URL || (local ? "http://127.0.0.1:8545" : "https://testrpc.xlayer.tech/terigon");
const seed = env.PERMIT_SIGNING_SEED as Hex | undefined;
if (!seed || !isHex(seed) || seed.length !== 66) throw new Error("Set PERMIT_SIGNING_SEED first. Run: npm run permit:keygen");
const optional = (k: string): Address | undefined => (env[k] ? getAddress(env[k]!) : undefined);

const chainId = local ? 31337 : 1952;
const chain = defineChain({ id: chainId, name: target, nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const pub = createPublicClient({ chain, transport: http(rpc) }) as PublicClient;
const actual = await pub.getChainId().catch(() => { throw new Error(`No chain answered at ${rpc}.${local ? " Start one with: npm run chain:node" : ""}`); });
if (actual !== chainId) throw new Error(`${rpc} is chain ${actual}, but "${target}" is chain ${chainId}. Nothing was deployed.`);

let account: ReturnType<typeof privateKeyToAccount> | Address;
if (env.DEPLOYER_PRIVATE_KEY) account = privateKeyToAccount(env.DEPLOYER_PRIVATE_KEY as Hex);
else if (local) account = ((await pub.request({ method: "eth_accounts" } as never)) as Address[])[0];
else throw new Error("Set DEPLOYER_PRIVATE_KEY to a testnet account that holds test OKB.");
const me = typeof account === "string" ? account : account.address;
const wallet = createWalletClient({ account, chain, transport: http(rpc) });
console.log(`Deploying to ${target} (chain ${chainId}) from ${me}, balance ${formatEther(await pub.getBalance({ address: me }))} OKB`);

const keys = keysFromSeed(seed);
// Use the chain's native verifier only after it accepts a good signature and rejects a bad one.
const digest = toHex(toBytes("launchpad verifier probe", { size: 32 }));
const signature = signDigest(digest, keys.secretKey);
const ask = async (msg: Hex) => (await pub.call({ to: XLAYER_MLDSA65, data: concat([toHex(keys.publicKey), signature, msg]) }).catch(() => ({ data: undefined }))).data;
const [good, bad] = [await ask(digest), await ask(toHex(1, { size: 32 }))];
const isTrue = (d?: Hex) => !!d && d.length === 66 && BigInt(d) === 1n;
const usePrecompile = isTrue(good) && !isTrue(bad);
console.log(usePrecompile ? "Using the chain's native ML-DSA-65 verifier." : "No native ML-DSA-65 verifier found. Deploying the Solidity verifier; each launch check costs about 18 million gas.");

const stocks = env.STOCKS_JSON ? (JSON.parse(env.STOCKS_JSON) as { symbol: string; name: string; address: Address; target: string }[]).map((s) => ({ ...s, address: getAddress(s.address) })) : undefined;
const d = await deployAll(pub, wallet, account, chain, {
  publicKey: keys.publicKey, usePrecompile, treasury: optional("TREASURY_ADDRESS"), stocks, okbTarget: env.OKB_TARGET || undefined, stockTarget: env.STOCK_TARGET || undefined,
  existing: { wokb: optional("WOKB_ADDRESS"), v2Factory: optional("V2_FACTORY_ADDRESS"), v2Router: optional("V2_ROUTER_ADDRESS") }, log: (m) => console.log(`  ${m}`),
});
mkdirSync("deployments", { recursive: true });
const name = env.DEPLOYMENT_NAME || target;
const file = `deployments/${name}.json`;
if (existsSync(file)) renameSync(file, `deployments/${name}.previous.json`);
writeFileSync(file, `${JSON.stringify(d, null, 2)}\n`);
console.log(`\nWrote ${file}. In .env.local set CHAIN_MODE=chain${local ? "" : ` and DEPLOYMENT=${name}`}, then start the app.`);
