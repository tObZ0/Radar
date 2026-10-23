/**
 * Local EVM harness: compiles fixtures with solc-js and runs them on an
 * in-process ganache chain. Used to exercise RADAR's RPC code paths against
 * real contract execution (not mocked responses).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { createPublicClient, createWalletClient, custom, getAddress, type Abi, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { ChainConfig } from "@radar/chains";

const require = createRequire(import.meta.url);

type Artifact = { abi: Abi; bytecode: Hex };
let compiled: Record<string, Artifact> | undefined;

export function compileFixtures(): Record<string, Artifact> {
  if (compiled) return compiled;
  const solc = require("solc");
  const src = readFileSync(join(__dirname, "contracts/Fixtures.sol"), "utf8");
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources: { "Fixtures.sol": { content: src } },
        settings: { evmVersion: "paris", optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
      }),
    ),
  );
  const errs = (out.errors ?? []).filter((e: { severity: string }) => e.severity === "error");
  if (errs.length) throw new Error(errs.map((e: { formattedMessage: string }) => e.formattedMessage).join("\n"));
  compiled = {};
  for (const [name, c] of Object.entries(out.contracts["Fixtures.sol"] as Record<string, { abi: Abi; evm: { bytecode: { object: string } } }>)) {
    compiled[name] = { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
  }
  return compiled;
}

export const PK = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318" as const;
export const account = privateKeyToAccount(PK);

export interface LocalEvm {
  provider: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown>; disconnect: () => Promise<void> };
  client: PublicClient;
  wallet: WalletClient;
  chain: ChainConfig;
  deploy: (name: string, args?: unknown[]) => Promise<Address>;
  write: (address: Address, name: string, fn: string, args?: unknown[]) => Promise<Hex>;
  mine: (n?: number) => Promise<void>;
  snapshot: () => Promise<string>;
  revert: (id: string) => Promise<void>;
  close: () => Promise<void>;
}

export async function startEvm(overrides: Partial<ChainConfig> = {}): Promise<LocalEvm> {
  const ganache = require("ganache");
  const provider = ganache.provider({
    chain: { chainId: 31337, hardfork: "merge" },
    wallet: { accounts: [{ secretKey: PK, balance: "0x" + (10n ** 24n).toString(16) }] },
    logging: { quiet: true },
    miner: { instamine: "eager" },
  });
  const chain: ChainConfig = {
    id: 31337,
    slug: "local",
    name: "Local EVM",
    shortName: "Local",
    testnet: true,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["http://local"],
    wsUrls: [],
    explorerUrl: "http://explorer.local",
    confirmations: 0,
    logBlockRange: 5,
    avgBlockTimeMs: 1000,
    stablecoins: [],
    dexes: [],
    indexing: [],
    features: { tokens: true, dex: false, walletHistory: false, mainnet: false },
    color: "#000",
    ...overrides,
  };
  const transport = custom(provider);
  const viemChain = { id: 31337, name: "local", nativeCurrency: chain.nativeCurrency, rpcUrls: { default: { http: ["http://local"] } } } as const;
  const client = createPublicClient({ chain: viemChain, transport, cacheTime: 0 }) as PublicClient;
  const wallet = createWalletClient({ account, chain: viemChain, transport });
  const art = compileFixtures();
  const abis = new Map<string, Abi>();

  return {
    provider,
    client,
    wallet,
    chain,
    async deploy(name, args = []) {
      const a = art[name];
      if (!a) throw new Error(`no fixture ${name}`);
      const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, account, chain: viemChain });
      const r = await client.waitForTransactionReceipt({ hash });
      abis.set(r.contractAddress!.toLowerCase(), a.abi);
      return getAddress(r.contractAddress!);
    },
    async write(address, name, fn, args = []) {
      const hash = await wallet.writeContract({ address, abi: art[name]!.abi, functionName: fn, args, account, chain: viemChain });
      await client.waitForTransactionReceipt({ hash });
      return hash;
    },
    async mine(n = 1) {
      for (let i = 0; i < n; i++) await provider.request({ method: "evm_mine", params: [] });
    },
    async snapshot() {
      return (await provider.request({ method: "evm_snapshot", params: [] })) as string;
    },
    async revert(id) {
      await provider.request({ method: "evm_revert", params: [id] });
    },
    close: () => provider.disconnect(),
  };
}
