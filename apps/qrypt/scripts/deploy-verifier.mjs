// Deploys QryptVerifier to X Layer Testnet, then checks it with one valid and one tampered signature.
// Usage: DEPLOYER_PRIVATE_KEY=0x... pnpm contracts:deploy
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatEther, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const key = process.env.DEPLOYER_PRIVATE_KEY;
if (!/^0x[0-9a-fA-F]{64}$/.test(key ?? "")) {
  console.error("Set DEPLOYER_PRIVATE_KEY to a 0x-prefixed key of a testnet-only account that holds test OKB.");
  process.exit(1);
}
const rpc = process.env.DEPLOY_RPC_URL ?? "https://testrpc.xlayer.tech/terigon";
const chain = { id: 1952, name: "X Layer Testnet", nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } };

// Node strips the types from the generated artifact.
const { qryptVerifierAbi: abi, qryptVerifierBytecode: bytecode, qryptVerifierRuntimeBytecode: runtime } = await import("../src/lib/xlayer/verifier-artifact.ts");
const v = JSON.parse(readFileSync(new URL("../src/lib/xlayer/probe-vectors.json", import.meta.url), "utf8"))["ML-DSA-65"];

const account = privateKeyToAccount(key);
const client = createPublicClient({ chain, transport: http() });
const wallet = createWalletClient({ account, chain, transport: http() });

const chainId = await client.getChainId();
if (chainId !== chain.id) throw new Error(`Refusing to deploy: the RPC reports chain ${chainId}, not ${chain.id}.`);
const balance = await client.getBalance({ address: account.address });
console.log(`Deployer ${account.address}, balance ${formatEther(balance)} OKB`);
if (balance === 0n) throw new Error("The deployer has no test OKB.");

const hash = await wallet.deployContract({ abi, bytecode });
console.log(`Deployment transaction ${hash}`);
const receipt = await client.waitForTransactionReceipt({ hash });
if (receipt.status !== "success" || !receipt.contractAddress) throw new Error("The deployment reverted.");
const address = receipt.contractAddress;
if ((await client.getCode({ address })) !== runtime) throw new Error("The deployed code does not match the artifact.");

const check = (payload) => client.readContract({ address, abi, functionName: "verify", args: [1, v.publicKey, payload, v.signature] });
const flipped = `0x${v.payload[2] === "0" ? "1" : "0"}${v.payload.slice(3)}`;
if ((await check(v.payload)) !== true || (await check(flipped)) !== false) throw new Error("The contract gave a wrong answer.");

console.log(`Deployed in block ${receipt.blockNumber} and checked.\n\nNEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS=${address}`);
