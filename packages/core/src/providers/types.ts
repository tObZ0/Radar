import type { Address, Hash } from "viem";

export interface NormalizedTx {
  hash: Hash;
  blockNumber: number;
  timestamp: number;
  from: Address;
  to: Address | null;
  value: string; // wei, decimal string
  status: "success" | "failed" | "unknown";
  method?: string;
  createdContract?: Address | null;
  fee?: string;
}

export interface NormalizedTokenTransfer {
  hash: Hash;
  blockNumber: number;
  timestamp: number;
  logIndex?: number;
  token: Address;
  tokenSymbol?: string;
  tokenName?: string;
  tokenDecimals?: number;
  from: Address;
  to: Address;
  value: string; // raw units
}

export interface NormalizedInternalCreate {
  hash: Hash;
  blockNumber: number;
  timestamp: number;
  from: Address;
  contract: Address;
  type: string;
}

/** Native-value transfer made by a contract call (e.g. a router paying out ETH on a sell). */
export interface NormalizedInternalTransfer {
  hash: Hash;
  blockNumber: number;
  timestamp: number;
  from: Address;
  to: Address;
  value: string; // wei
}

export interface ContractInfo {
  address: Address;
  isContract: boolean;
  verified: boolean | null; // null = provider can't say
  contractName?: string;
  compiler?: string;
  creator?: Address;
  creationTx?: Hash;
  proxyImplementation?: Address;
  sourceAvailable: boolean;
  abi?: unknown[];
  sourceCode?: string;
}

export interface TokenHolder {
  address: Address;
  balance: string; // raw units
}

export interface Page<T> {
  items: T[];
  nextCursor?: string;
}

/** Explorer/indexer abstraction. Methods throw ProviderError when unsupported. */
export interface ExplorerProvider {
  readonly name: string;
  txList(address: Address, cursor?: string, limit?: number): Promise<Page<NormalizedTx>>;
  tokenTransfers(address: Address, opts?: { token?: Address; cursor?: string; limit?: number }): Promise<Page<NormalizedTokenTransfer>>;
  internalCreates(address: Address): Promise<NormalizedInternalCreate[]>;
  /** Successful internal native-value transfers to or from the address, newest first. */
  internalTransfers?(address: Address, cursor?: string, limit?: number): Promise<Page<NormalizedInternalTransfer>>;
  /**
   * Every successful native-value internal transfer and ERC-20 transfer inside one
   * transaction, whoever the parties are (used to find where a swap paid out).
   */
  txTransfers?(hash: Hash): Promise<{ internal: NormalizedInternalTransfer[]; tokens: NormalizedTokenTransfer[] }>;
  contractInfo(address: Address): Promise<ContractInfo>;
  /** Oldest transaction, when the provider supports ascending order. */
  firstTx?(address: Address): Promise<NormalizedTx | null>;
  tokenHolders(token: Address, limit?: number): Promise<{ holders: TokenHolder[]; holderCount?: number }>;
}
