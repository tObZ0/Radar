#!/usr/bin/env node
/**
 * Local development / E2E chain: ganache on :8545 (chain 31337) with the canonical ERC-5564
 * Announcer and ERC-6538 Registry deployed from their creation bytecode, plus a test ERC-20.
 * Deployments come from a fixed deployer at nonces 0,1,2, so addresses are deterministic:
 *   NEXT_PUBLIC_LOCAL_RPC_URL=http://127.0.0.1:8545 NEXT_PUBLIC_LOCAL_CHAIN_ID=31337
 *   NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS / _REGISTRY_ADDRESS printed below.
 * Test keys only. Never use them anywhere else.
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, defineChain, getContractAddress, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const require = createRequire(import.meta.url);
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export const DEPLOYER_PK = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318";
/** Funded accounts for browser tests (well-known public development keys, worthless anywhere else). */
export const TEST_ACCOUNTS = [
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
  "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e",
];
const PORT = Number(process.env.LOCAL_CHAIN_PORT ?? 8545);
const chain = defineChain({ id: 31337, name: "Local", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [`http://127.0.0.1:${PORT}`] } } });

const deployer = privateKeyToAccount(DEPLOYER_PK);
export const ADDRESSES = {
  announcer: getContractAddress({ from: deployer.address, nonce: 0n }),
  registry: getContractAddress({ from: deployer.address, nonce: 1n }),
  token: getContractAddress({ from: deployer.address, nonce: 2n }),
};

function canonicalBytecode() {
  const src = readFileSync(here("../../../packages/stealth/src/canonical-bytecode.ts"), "utf8");
  const [announcer, registry] = [...src.matchAll(/"(0x[0-9a-f]+)"/g)].map((m) => m[1]);
  return { announcer, registry };
}

function compileToken() {
  const solc = require("solc");
  const content = readFileSync(here("../../../packages/stealth/test/contracts/TestToken.sol"), "utf8");
  const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "T.sol": { content } }, settings: { evmVersion: "shanghai", optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } })));
  const c = out.contracts["T.sol"].TestToken;
  return { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
}

export async function startLocalChain() {
  const ganache = require("ganache");
  const server = ganache.server({
    chain: { chainId: 31337, hardfork: "shanghai" },
    wallet: { accounts: [DEPLOYER_PK, ...TEST_ACCOUNTS].map((secretKey) => ({ secretKey, balance: `0x${parseEther("1000").toString(16)}` })) },
    miner: { blockTime: 0 },
    logging: { quiet: true },
  });
  await server.listen(PORT);
  const transport = http(`http://127.0.0.1:${PORT}`);
  const client = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ chain, transport, account: deployer });
  const { announcer, registry } = canonicalBytecode();
  const token = compileToken();
  for (const bytecode of [announcer, registry]) await client.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi: [], bytecode }) });
  await client.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi: token.abi, bytecode: token.bytecode, args: ["Test Dollar", "TUSD", 6, 10_000_000n * 10n ** 6n] }) });
  // Give every test account test tokens.
  const { encodeFunctionData } = await import("viem");
  for (const pk of TEST_ACCOUNTS) {
    await client.waitForTransactionReceipt({
      hash: await wallet.sendTransaction({ to: ADDRESSES.token, data: encodeFunctionData({ abi: token.abi, functionName: "transfer", args: [privateKeyToAccount(pk).address, 1_000_000n * 10n ** 6n] }) }),
    });
  }
  for (const [k, a] of Object.entries(ADDRESSES)) if ((await client.getCode({ address: a })) === undefined) throw new Error(`${k} missing`);
  return { server, client, addresses: ADDRESSES, rpcUrl: `http://127.0.0.1:${PORT}` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { addresses, rpcUrl } = await startLocalChain();
  const env = {
    NEXT_PUBLIC_LOCAL_RPC_URL: rpcUrl,
    NEXT_PUBLIC_LOCAL_CHAIN_ID: "31337",
    NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS: addresses.announcer,
    NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS: addresses.registry,
  };
  if (process.env.WRITE_ENV) writeFileSync(process.env.WRITE_ENV, Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
  console.log(`Local chain ready on ${rpcUrl}`);
  console.log(JSON.stringify({ ...env, TEST_TOKEN: addresses.token }, null, 2));
}
