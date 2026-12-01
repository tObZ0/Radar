/**
 * In-process EVM (ganache, shanghai) for SHADE tests. Deploys the canonical ERC-5564 /
 * ERC-6538 creation bytecode so transaction code paths run against real contract execution.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, custom, defineChain, getAddress, type Abi, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ERC5564_ANNOUNCER_CREATION_BYTECODE, ERC6538_REGISTRY_CREATION_BYTECODE } from "../src/canonical-bytecode";

const require = createRequire(import.meta.url);

export const FUNDED_PK = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318" as const;
export const funded = privateKeyToAccount(FUNDED_PK);

export const localChain = defineChain({
  id: 31337,
  name: "Local EVM",
  nativeCurrency: { name: "Hype", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["http://local.invalid"] } },
});

let tokenArtifact: { abi: Abi; bytecode: Hex } | undefined;
function compileTestToken() {
  if (tokenArtifact) return tokenArtifact;
  const solc = require("solc");
  const src = readFileSync(fileURLToPath(new URL("./contracts/TestToken.sol", import.meta.url)), "utf8");
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources: { "TestToken.sol": { content: src } },
        settings: { evmVersion: "shanghai", optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
      }),
    ),
  );
  const errors = (out.errors ?? []).filter((e: { severity: string }) => e.severity === "error");
  if (errors.length) throw new Error(errors.map((e: { formattedMessage: string }) => e.formattedMessage).join("\n"));
  const c = out.contracts["TestToken.sol"].TestToken;
  tokenArtifact = { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
  return tokenArtifact;
}

export interface LocalEvm {
  client: PublicClient;
  wallet: WalletClient;
  request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
  deployCode: (bytecode: Hex) => Promise<Address>;
  deployCanonical: () => Promise<{ announcer: Address; registry: Address }>;
  /** Deploys TestToken; the whole supply goes to the funded account. */
  deployToken: (args?: { name?: string; symbol?: string; decimals?: number; supply?: bigint }) => Promise<Address>;
  /** Credit native balance to any address (ganache evm_setAccountBalance). */
  setBalance: (address: Address, wei: bigint) => Promise<void>;
  close: () => Promise<void>;
}

export async function startEvm(): Promise<LocalEvm> {
  const ganache = require("ganache");
  const provider = ganache.provider({
    chain: { chainId: localChain.id, hardfork: "shanghai" },
    wallet: { accounts: [{ secretKey: FUNDED_PK, balance: `0x${(10n ** 24n).toString(16)}` }] },
    logging: { quiet: true },
    miner: { instamine: "eager" },
  });
  const transport = custom({ request: (a: { method: string; params?: unknown[] }) => provider.request(a) });
  const client = createPublicClient({ chain: localChain, transport, pollingInterval: 50 }) as PublicClient;
  const wallet = createWalletClient({ chain: localChain, transport, account: funded, pollingInterval: 50 });

  const deployCode = async (bytecode: Hex) => {
    const hash = await wallet.deployContract({ abi: [], bytecode, account: funded, chain: localChain });
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (!receipt.contractAddress || receipt.status !== "success") throw new Error("deployment failed");
    return getAddress(receipt.contractAddress);
  };

  return {
    client,
    wallet,
    request: (a) => provider.request(a),
    deployCode,
    deployCanonical: async () => ({
      announcer: await deployCode(ERC5564_ANNOUNCER_CREATION_BYTECODE),
      registry: await deployCode(ERC6538_REGISTRY_CREATION_BYTECODE),
    }),
    deployToken: async ({ name = "Test Dollar", symbol = "TUSD", decimals = 6, supply = 1_000_000n * 10n ** 6n } = {}) => {
      const { abi, bytecode } = compileTestToken();
      const hash = await wallet.deployContract({ abi, bytecode, args: [name, symbol, decimals, supply], account: funded, chain: localChain });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (!receipt.contractAddress) throw new Error("token deployment failed");
      return getAddress(receipt.contractAddress);
    },
    setBalance: async (address, wei) => {
      await provider.request({ method: "evm_setAccountBalance", params: [address, `0x${wei.toString(16)}`] });
    },
    close: () => provider.disconnect(),
  };
}
