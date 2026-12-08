import { getAddress, type Address, type Hash } from "viem";
import { fetchJson } from "../http";
import { ProviderError } from "../errors";
import type { ContractInfo, ExplorerProvider, NormalizedInternalCreate, NormalizedInternalTransfer, NormalizedTokenTransfer, NormalizedTx, Page } from "./types";

/* Blockscout API v2 responses differ slightly between versions, so fields are read defensively. */
type AddrRef = { hash?: string } | null | undefined;
interface BsPage<T> {
  items: T[];
  next_page_params: Record<string, string | number> | null;
}

const addr = (a: AddrRef | string | undefined | null): Address | null => {
  const h = typeof a === "string" ? a : a?.hash;
  return h ? getAddress(h) : null;
};
const ts = (iso: string | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : 0);
const encodeCursor = (p: Record<string, string | number> | null) =>
  p ? Buffer.from(JSON.stringify(p)).toString("base64url") : undefined;
const decodeCursor = (c?: string): string => {
  if (!c) return "";
  const obj = JSON.parse(Buffer.from(c, "base64url").toString()) as Record<string, string | number>;
  return Object.entries(obj)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
};

type BsTokenTransfer = {
  transaction_hash?: Hash;
  tx_hash?: Hash;
  block_number?: number;
  timestamp: string;
  log_index?: number | string;
  token: { address?: string; address_hash?: string; symbol?: string; name?: string; decimals?: string | null; type?: string };
  from: AddrRef;
  to: AddrRef;
  total: { value?: string; decimals?: string } | null;
};
type BsInternal = { type: string; from: AddrRef; to: AddrRef; value: string; transaction_hash: Hash; block_number?: number; block?: number; timestamp: string; success?: boolean };

const mapTokenTransfers = (items: BsTokenTransfer[]): NormalizedTokenTransfer[] =>
  items
    .filter((t) => t.total?.value != null && addr(t.from) && addr(t.to) && (t.token.address ?? t.token.address_hash))
    .map((t) => ({
      hash: (t.transaction_hash ?? t.tx_hash)!,
      blockNumber: t.block_number ?? 0,
      timestamp: ts(t.timestamp),
      logIndex: t.log_index != null ? Number(t.log_index) : undefined,
      token: getAddress((t.token.address ?? t.token.address_hash)!),
      tokenSymbol: t.token.symbol ?? undefined,
      tokenName: t.token.name ?? undefined,
      tokenDecimals: t.token.decimals != null ? Number(t.token.decimals) : undefined,
      from: addr(t.from)!,
      to: addr(t.to)!,
      value: t.total!.value!,
    }));

const mapInternal = (items: BsInternal[]): NormalizedInternalTransfer[] =>
  items
    .filter((t) => t.success !== false && t.value && t.value !== "0" && addr(t.from) && addr(t.to))
    .map((t) => ({
      hash: t.transaction_hash,
      blockNumber: t.block_number ?? t.block ?? 0,
      timestamp: ts(t.timestamp),
      from: addr(t.from)!,
      to: addr(t.to)!,
      value: t.value,
    }));

export class BlockscoutProvider implements ExplorerProvider {
  readonly name: string;
  private readonly base: string;

  constructor(apiUrl: string, label = "blockscout") {
    this.base = apiUrl.replace(/\/$/, "") + "/v2";
    this.name = label;
  }

  private get<T>(path: string, query = ""): Promise<T> {
    const sep = path.includes("?") ? "&" : "?";
    return fetchJson<T>(`${this.base}${path}${query ? sep + query : ""}`, { provider: this.name });
  }

  async txList(address: Address, cursor?: string): Promise<Page<NormalizedTx>> {
    type T = {
      hash: Hash;
      block_number?: number;
      block?: number;
      timestamp: string;
      from: AddrRef;
      to: AddrRef;
      value: string;
      status: string | null;
      method: string | null;
      created_contract: AddrRef;
      fee?: { value: string } | null;
    };
    const r = await this.get<BsPage<T>>(`/addresses/${address}/transactions`, decodeCursor(cursor));
    return {
      items: r.items.map((t) => ({
        hash: t.hash,
        blockNumber: t.block_number ?? t.block ?? 0,
        timestamp: ts(t.timestamp),
        from: addr(t.from)!,
        to: addr(t.to),
        value: t.value ?? "0",
        status: t.status === "ok" ? "success" : t.status === "error" ? "failed" : "unknown",
        method: t.method ?? undefined,
        createdContract: addr(t.created_contract),
        fee: t.fee?.value,
      })),
      nextCursor: encodeCursor(r.next_page_params),
    };
  }

  async tokenTransfers(address: Address, opts: { token?: Address; cursor?: string } = {}): Promise<Page<NormalizedTokenTransfer>> {
    const q = ["type=ERC-20", opts.token ? `token=${opts.token}` : "", decodeCursor(opts.cursor)].filter(Boolean).join("&");
    const r = await this.get<BsPage<BsTokenTransfer>>(`/addresses/${address}/token-transfers`, q);
    return { items: mapTokenTransfers(r.items), nextCursor: encodeCursor(r.next_page_params) };
  }

  async txTransfers(hash: Hash): Promise<{ internal: NormalizedInternalTransfer[]; tokens: NormalizedTokenTransfer[] }> {
    const [int, tok] = await Promise.all([
      this.get<BsPage<BsInternal>>(`/transactions/${hash}/internal-transactions`),
      this.get<BsPage<BsTokenTransfer>>(`/transactions/${hash}/token-transfers`, "type=ERC-20"),
    ]);
    return { internal: mapInternal(int.items), tokens: mapTokenTransfers(tok.items) };
  }

  async internalCreates(address: Address): Promise<NormalizedInternalCreate[]> {
    type T = {
      type: string;
      created_contract: AddrRef;
      from: AddrRef;
      transaction_hash: Hash;
      block_number?: number;
      block?: number;
      timestamp: string;
      success?: boolean;
    };
    const r = await this.get<BsPage<T>>(`/addresses/${address}/internal-transactions`);
    return r.items
      .filter((t) => t.type?.startsWith("create") && t.created_contract && t.success !== false)
      .map((t) => ({
        hash: t.transaction_hash,
        blockNumber: t.block_number ?? t.block ?? 0,
        timestamp: ts(t.timestamp),
        from: addr(t.from)!,
        contract: addr(t.created_contract)!,
        type: t.type,
      }));
  }

  async internalTransfers(address: Address, cursor?: string): Promise<Page<NormalizedInternalTransfer>> {
    const r = await this.get<BsPage<BsInternal>>(`/addresses/${address}/internal-transactions`, decodeCursor(cursor));
    return { items: mapInternal(r.items), nextCursor: encodeCursor(r.next_page_params) };
  }

  async contractInfo(address: Address): Promise<ContractInfo> {
    type A = {
      is_contract: boolean;
      is_verified: boolean | null;
      name?: string | null;
      creator_address_hash?: string | null;
      creation_tx_hash?: Hash | null;
      creation_transaction_hash?: Hash | null;
      implementations?: { address?: string; address_hash?: string }[] | null;
    };
    const a = await this.get<A>(`/addresses/${address}`);
    const impl = a.implementations?.[0];
    const info: ContractInfo = {
      address,
      isContract: a.is_contract,
      verified: a.is_verified ?? null,
      contractName: a.name ?? undefined,
      creator: a.creator_address_hash ? getAddress(a.creator_address_hash) : undefined,
      creationTx: a.creation_tx_hash ?? a.creation_transaction_hash ?? undefined,
      proxyImplementation: impl ? getAddress((impl.address ?? impl.address_hash)!) : undefined,
      sourceAvailable: false,
    };
    if (a.is_contract && a.is_verified) {
      try {
        const sc = await this.get<{ name?: string; compiler_version?: string; abi?: unknown[]; source_code?: string }>(
          `/smart-contracts/${address}`,
        );
        info.contractName = sc.name ?? info.contractName;
        info.compiler = sc.compiler_version;
        info.abi = sc.abi;
        info.sourceCode = sc.source_code;
        info.sourceAvailable = Boolean(sc.source_code);
      } catch {
        // verified flag still stands; source fetch is best-effort
      }
    }
    return info;
  }

  async tokenHolders(token: Address, limit = 50) {
    type H = { address: AddrRef; value: string };
    const [h, counters] = await Promise.all([
      this.get<BsPage<H>>(`/tokens/${token}/holders`),
      this.get<{ token_holders_count?: string }>(`/tokens/${token}/counters`).catch(() => null),
    ]);
    if (!h?.items) throw new ProviderError("PROVIDER_ERROR", "Holder data unavailable", this.name);
    return {
      holders: h.items.slice(0, limit).map((x) => ({ address: addr(x.address)!, balance: x.value })),
      holderCount: counters?.token_holders_count != null ? Number(counters.token_holders_count) : undefined,
    };
  }
}
