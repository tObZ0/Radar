import { getAddress, type Address, type Hash } from "viem";
import { fetchJson } from "../http";
import { ProviderError } from "../errors";
import type { ContractInfo, ExplorerProvider, NormalizedInternalCreate, NormalizedInternalTransfer, NormalizedTokenTransfer, NormalizedTx, Page } from "./types";

interface EsResponse<T> {
  status: string;
  message: string;
  result: T;
}

/**
 * Etherscan API V2 (single key, `chainid` parameter). Free-tier coverage of
 * individual chains is decided by Etherscan; errors are surfaced verbatim.
 */
export class EtherscanV2Provider implements ExplorerProvider {
  readonly name = "etherscan-v2";
  constructor(
    private readonly chainId: number,
    private readonly apiKey: string,
    private readonly baseUrl = "https://api.etherscan.io/v2/api",
  ) {}

  private async call<T>(params: Record<string, string | number>): Promise<T> {
    const q = new URLSearchParams({ chainid: String(this.chainId), ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), apikey: this.apiKey });
    const r = await fetchJson<EsResponse<T>>(`${this.baseUrl}?${q}`, { provider: this.name });
    if (r.status === "0") {
      // "No transactions found" is an empty result, not an error.
      if (/no (transactions|records) found/i.test(r.message) || (Array.isArray(r.result) && r.result.length === 0)) return [] as T;
      const detail = typeof r.result === "string" ? r.result : r.message;
      throw new ProviderError(/rate limit/i.test(detail) ? "RATE_LIMITED" : "PROVIDER_ERROR", `Etherscan: ${detail}`, this.name);
    }
    return r.result;
  }

  async txList(address: Address, cursor?: string, limit = 50): Promise<Page<NormalizedTx>> {
    const page = cursor ? Number(cursor) : 1;
    type T = { hash: Hash; blockNumber: string; timeStamp: string; from: string; to: string; value: string; isError: string; txreceipt_status: string; functionName?: string; contractAddress?: string; gasUsed: string; gasPrice: string };
    const r = await this.call<T[]>({ module: "account", action: "txlist", address, page, offset: limit, sort: "desc" });
    return {
      items: r.map((t) => ({
        hash: t.hash,
        blockNumber: Number(t.blockNumber),
        timestamp: Number(t.timeStamp),
        from: getAddress(t.from),
        to: t.to ? getAddress(t.to) : null,
        value: t.value,
        status: t.isError === "1" ? "failed" : "success",
        method: t.functionName ? t.functionName.split("(")[0] : undefined,
        createdContract: t.contractAddress ? getAddress(t.contractAddress) : null,
        fee: (BigInt(t.gasUsed || "0") * BigInt(t.gasPrice || "0")).toString(),
      })),
      nextCursor: r.length === limit ? String(page + 1) : undefined,
    };
  }

  async firstTx(address: Address): Promise<NormalizedTx | null> {
    type T = { hash: Hash; blockNumber: string; timeStamp: string; from: string; to: string; value: string; isError: string };
    const r = await this.call<T[]>({ module: "account", action: "txlist", address, page: 1, offset: 1, sort: "asc" });
    const t = r[0];
    if (!t) return null;
    return { hash: t.hash, blockNumber: Number(t.blockNumber), timestamp: Number(t.timeStamp), from: getAddress(t.from), to: t.to ? getAddress(t.to) : null, value: t.value, status: t.isError === "1" ? "failed" : "success" };
  }

  async tokenTransfers(address: Address, opts: { token?: Address; cursor?: string; limit?: number } = {}): Promise<Page<NormalizedTokenTransfer>> {
    const page = opts.cursor ? Number(opts.cursor) : 1;
    const limit = opts.limit ?? 50;
    type T = { hash: Hash; blockNumber: string; timeStamp: string; logIndex: string; contractAddress: string; tokenSymbol: string; tokenName: string; tokenDecimal: string; from: string; to: string; value: string };
    const r = await this.call<T[]>({
      module: "account",
      action: "tokentx",
      address,
      ...(opts.token ? { contractaddress: opts.token } : {}),
      page,
      offset: limit,
      sort: "desc",
    });
    return {
      items: r.map((t) => ({
        hash: t.hash,
        blockNumber: Number(t.blockNumber),
        timestamp: Number(t.timeStamp),
        logIndex: Number(t.logIndex),
        token: getAddress(t.contractAddress),
        tokenSymbol: t.tokenSymbol,
        tokenName: t.tokenName,
        tokenDecimals: Number(t.tokenDecimal),
        from: getAddress(t.from),
        to: getAddress(t.to),
        value: t.value,
      })),
      nextCursor: r.length === limit ? String(page + 1) : undefined,
    };
  }

  async internalCreates(address: Address): Promise<NormalizedInternalCreate[]> {
    type T = { hash: Hash; blockNumber: string; timeStamp: string; from: string; contractAddress: string; type: string; isError: string };
    const r = await this.call<T[]>({ module: "account", action: "txlistinternal", address, page: 1, offset: 100, sort: "desc" });
    return r
      .filter((t) => t.type.startsWith("create") && t.contractAddress && t.isError !== "1")
      .map((t) => ({ hash: t.hash, blockNumber: Number(t.blockNumber), timestamp: Number(t.timeStamp), from: getAddress(t.from), contract: getAddress(t.contractAddress), type: t.type }));
  }

  async internalTransfers(address: Address, cursor?: string, limit = 100): Promise<Page<NormalizedInternalTransfer>> {
    const page = cursor ? Number(cursor) : 1;
    type T = { hash: Hash; blockNumber: string; timeStamp: string; from: string; to: string; value: string; isError: string };
    const r = await this.call<T[]>({ module: "account", action: "txlistinternal", address, page, offset: limit, sort: "desc" });
    return {
      items: r
        .filter((t) => t.isError !== "1" && t.value !== "0" && t.to)
        .map((t) => ({ hash: t.hash, blockNumber: Number(t.blockNumber), timestamp: Number(t.timeStamp), from: getAddress(t.from), to: getAddress(t.to), value: t.value })),
      nextCursor: r.length === limit ? String(page + 1) : undefined,
    };
  }

  async contractInfo(address: Address): Promise<ContractInfo> {
    type S = { SourceCode: string; ABI: string; ContractName: string; CompilerVersion: string; Proxy: string; Implementation: string };
    type C = { contractAddress: string; contractCreator: string; txHash: Hash };
    const [src, creation] = await Promise.all([
      this.call<S[]>({ module: "contract", action: "getsourcecode", address }),
      this.call<C[]>({ module: "contract", action: "getcontractcreation", contractaddresses: address }).catch(() => [] as C[]),
    ]);
    const s = src[0];
    const verified = Boolean(s && s.SourceCode);
    let abi: unknown[] | undefined;
    if (verified && s!.ABI.startsWith("[")) {
      try {
        abi = JSON.parse(s!.ABI) as unknown[];
      } catch {
        abi = undefined;
      }
    }
    const c = creation[0];
    return {
      address,
      isContract: Boolean(c) || verified,
      verified,
      contractName: s?.ContractName || undefined,
      compiler: s?.CompilerVersion || undefined,
      creator: c ? getAddress(c.contractCreator) : undefined,
      creationTx: c?.txHash,
      proxyImplementation: s?.Proxy === "1" && s.Implementation ? getAddress(s.Implementation) : undefined,
      sourceAvailable: verified,
      abi,
      sourceCode: verified ? s!.SourceCode : undefined,
    };
  }

  async tokenHolders(): Promise<{ holders: never[] }> {
    throw new ProviderError("UNSUPPORTED", "Token holder lists require an Etherscan paid plan; not available", this.name);
  }
}
