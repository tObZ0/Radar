/**
 * In-process EVM (ganache, shanghai) for SHADE tests. Deploys the canonical ERC-5564 /
 * ERC-6538 creation bytecode so transaction code paths run against real contract execution.
 */
import { createRequire } from "node:module";
import { createPublicClient, createWalletClient, custom, defineChain, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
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

export interface LocalEvm {
  client: PublicClient;
  wallet: WalletClient;
  request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
  deployCode: (bytecode: Hex) => Promise<Address>;
  deployCanonical: () => Promise<{ announcer: Address; registry: Address }>;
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
  const client = createPublicClient({ chain: localChain, transport }) as PublicClient;
  const wallet = createWalletClient({ chain: localChain, transport, account: funded });

  const deployCode = async (bytecode: Hex) => {
    const hash = await wallet.deployContract({ abi: [], bytecode, account: funded, chain: localChain });
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (!receipt.contractAddress || receipt.status !== "success") throw new Error("deployment failed");
    return receipt.contractAddress;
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
    close: () => provider.disconnect(),
  };
}
