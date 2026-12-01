import { createPublicClient, createWalletClient, http, type Account, type Address, type Hex, type PublicClient } from "viem";
import { settlementAbi, vaultAbi, registryAbi } from "@darkpool/chain";
import type { BaseConfig } from "./config";

export function publicClient(cfg: BaseConfig): PublicClient {
  return createPublicClient({ chain: cfg.chain, transport: http(cfg.rpcUrl, { retryCount: 3, timeout: 15_000 }) }) as PublicClient;
}

export function walletClient(cfg: BaseConfig, account: Account) {
  return createWalletClient({ chain: cfg.chain, transport: http(cfg.rpcUrl, { retryCount: 3, timeout: 15_000 }), account });
}

export interface OnchainOrderState {
  sold: bigint;
  bought: bigint;
  lastFillAt: number;
  lastBatchId: bigint;
}

/** Thin typed reads. Uses multicall only on chains that register Multicall3 (Elysium does; local anvil does not). */
export class Reader {
  constructor(private c: PublicClient, private cfg: BaseConfig) {}

  private get useMulticall() {
    return Boolean(this.cfg.chain.contracts?.multicall3);
  }

  async many<T>(calls: { address: Address; abi: readonly unknown[]; functionName: string; args?: readonly unknown[] }[]): Promise<T[]> {
    if (calls.length === 0) return [];
    if (this.useMulticall) {
      const res = await this.c.multicall({ contracts: calls as never, allowFailure: false });
      return res as T[];
    }
    return Promise.all(calls.map((x) => this.c.readContract(x as never))) as Promise<T[]>;
  }

  orderStates(hashes: Hex[]) {
    const s = this.cfg.deployment.settlement;
    return this.many<readonly [bigint, bigint, bigint, bigint]>(
      hashes.map((h) => ({ address: s, abi: settlementAbi, functionName: "orderState", args: [h] })),
    ).then((r) => r.map(([sold, lastFillAt, lastBatchId, bought]) => ({ sold, bought, lastFillAt: Number(lastFillAt), lastBatchId }) as OnchainOrderState));
  }

  cancelled(pairs: { maker: Address; hash: Hex }[]) {
    const s = this.cfg.deployment.settlement;
    return this.many<boolean>(pairs.map((p) => ({ address: s, abi: settlementAbi, functionName: "cancelled", args: [p.maker, p.hash] })));
  }

  epochs(makers: Address[]) {
    const s = this.cfg.deployment.settlement;
    return this.many<bigint>(makers.map((m) => ({ address: s, abi: settlementAbi, functionName: "makerEpoch", args: [m] })));
  }

  balances(pairs: { user: Address; token: Address }[]) {
    const v = this.cfg.deployment.vault;
    return this.many<bigint>(pairs.map((p) => ({ address: v, abi: vaultAbi, functionName: "balanceOf", args: [p.user, p.token] })));
  }

  async feeBps(): Promise<number> {
    return Number(await this.c.readContract({ address: this.cfg.deployment.settlement, abi: settlementAbi, functionName: "feeBps" }));
  }

  async lastBatchId(marketId: Hex): Promise<bigint> {
    return (await this.c.readContract({ address: this.cfg.deployment.settlement, abi: settlementAbi, functionName: "lastBatchId", args: [marketId] })) as bigint;
  }

  async paused(): Promise<boolean> {
    return (await this.c.readContract({ address: this.cfg.deployment.settlement, abi: settlementAbi, functionName: "paused" })) as boolean;
  }

  async matcher() {
    const m = (await this.c.readContract({ address: this.cfg.deployment.registry, abi: registryAbi, functionName: "current" })) as {
      signer: Address; encryptionKey: Hex; measurement: Hex; mode: number; activatedAt: bigint;
    };
    return { ...m, modeName: (["None", "OperatorTrusted", "Attested"] as const)[m.mode] ?? "None" };
  }
}
