import type { Address } from "viem";

/**
 * RADAR EVM chain registry.
 *
 * Every value in this file is either a well-known, publicly documented
 * deployment or is explicitly marked `unverified` / left undefined. Never add
 * a contract address here that has not been checked against the protocol's
 * official deployment list. See NETWORKS.md for sources.
 */

export type DexKind = "uniswap-v2" | "uniswap-v3";

export interface DexDeployment {
  id: string;
  name: string;
  kind: DexKind;
  factory: Address;
  router?: Address;
  /** v2 forks charge different fees; informational only. */
  feeBps?: number;
}

export type IndexingProvider =
  | { kind: "blockscout"; apiUrl: string }
  | { kind: "etherscan-v2" };

export interface ChainFeatures {
  /** Token lookups via ERC-20 RPC calls. */
  tokens: boolean;
  /** DEX-derived prices, pools and liquidity events. */
  dex: boolean;
  /** Wallet history requires an indexing provider. */
  walletHistory: boolean;
  /** Mainnet value at stake (false for testnets). */
  mainnet: boolean;
}

export interface ChainConfig {
  id: number;
  /** URL slug, e.g. /app/token/bsc/0x... */
  slug: string;
  name: string;
  shortName: string;
  testnet: boolean;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  /** Public RPC endpoints, overridable with RPC_URL_<SLUG> env vars. */
  rpcUrls: string[];
  wsUrls: string[];
  explorerUrl: string;
  /** Number of confirmations the indexer waits for before treating a block as final. */
  confirmations: number;
  /** Max blocks requested in one eth_getLogs call; public RPCs are restrictive. */
  logBlockRange: number;
  avgBlockTimeMs: number;
  wrappedNative?: Address;
  /** Stablecoins treated as $1 for USD pricing. Only add major, fully collateralised USD stables. */
  stablecoins: { address: Address; symbol: string; decimals: number }[];
  multicall3?: Address;
  dexes: DexDeployment[];
  indexing: IndexingProvider[];
  features: ChainFeatures;
  /** Free-form notes surfaced in the UI (e.g. verification caveats). */
  notes?: string[];
  color: string;
}

const MULTICALL3: Address = "0xcA11bde05977b3631167028862bE2a173976CA11";

export const CHAINS: ChainConfig[] = [
  {
    id: 4663,
    slug: "robinhood",
    name: "Robinhood Chain",
    shortName: "Robinhood",
    testnet: false,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://rpc.mainnet.chain.robinhood.com"],
    wsUrls: [],
    explorerUrl: "https://explorer.mainnet.chain.robinhood.com",
    confirmations: 1,
    logBlockRange: 2_000,
    avgBlockTimeMs: 250,
    // Wrapped ETH, multicall and DEX deployments on Robinhood Chain have not been
    // verified against official docs yet. They are configurable through env
    // (ROBINHOOD_WRAPPED_NATIVE, ROBINHOOD_DEXES) instead of hard-coded guesses.
    stablecoins: [],
    dexes: [],
    indexing: [{ kind: "blockscout", apiUrl: "https://explorer.mainnet.chain.robinhood.com/api" }],
    features: { tokens: true, dex: false, walletHistory: true, mainnet: true },
    notes: [
      "Robinhood Chain is an Ethereum L2 built by Robinhood. It is separate from Robinhood's brokerage app.",
      "Public RPC is rate-limited; configure RPC_URL_ROBINHOOD with a dedicated provider for production.",
      "DEX, wrapped ETH and Multicall3 addresses are not configured until verified from official sources.",
    ],
    color: "#c3f53c",
  },
  {
    id: 46630,
    slug: "robinhood-testnet",
    name: "Robinhood Chain Testnet",
    shortName: "RH Testnet",
    testnet: true,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://rpc.testnet.chain.robinhood.com"],
    wsUrls: [],
    explorerUrl: "https://explorer.testnet.chain.robinhood.com",
    confirmations: 1,
    logBlockRange: 2_000,
    avgBlockTimeMs: 250,
    stablecoins: [],
    dexes: [],
    indexing: [{ kind: "blockscout", apiUrl: "https://explorer.testnet.chain.robinhood.com/api" }],
    features: { tokens: true, dex: false, walletHistory: true, mainnet: false },
    notes: ["Testnet assets have no monetary value."],
    color: "#8fb82d",
  },
  {
    // Kinetiq's Elysium: an L2 that settles to HyperEVM and uses HYPE for gas.
    // Not the unrelated Vulcan Forged "Elysium" chain (ids 1338/1339).
    id: 99901,
    slug: "elysium",
    name: "Elysium",
    shortName: "Elysium",
    testnet: false,
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    // No keyless public mainnet RPC has been published. Set RPC_URL_ELYSIUM
    // (e.g. an Alchemy or Chainstack endpoint). Until then lookups return
    // PROVIDER_NOT_CONFIGURED instead of guessing.
    rpcUrls: [],
    wsUrls: [],
    explorerUrl: "https://elysium.kinetiq.xyz/explorer",
    confirmations: 1,
    logBlockRange: 2_000,
    avgBlockTimeMs: 100,
    stablecoins: [],
    dexes: [],
    indexing: [],
    features: { tokens: true, dex: false, walletHistory: false, mainnet: true },
    notes: [
      "Elysium is Kinetiq's Layer 2 for Hyperliquid. It settles to HyperEVM and pays gas in HYPE.",
      "Mainnet chain id 99901 comes from Alchemy and CoinStats listings; it was not confirmed with a live eth_chainId call.",
      "No public RPC is configured. Set RPC_URL_ELYSIUM to a provider endpoint.",
      "Explorer URL, wrapped HYPE, Multicall3 and DEX factories are unverified and not configured.",
    ],
    color: "#7cf5d4",
  },
  {
    id: 99801,
    slug: "elysium-testnet",
    name: "Elysium Testnet",
    shortName: "Elysium Test",
    testnet: true,
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: ["https://testnet-rpc.elysium.kinetiq.xyz"],
    wsUrls: [],
    explorerUrl: "https://elysium.kinetiq.xyz/testnet-explorer",
    confirmations: 1,
    logBlockRange: 2_000,
    avgBlockTimeMs: 100,
    stablecoins: [],
    dexes: [],
    indexing: [],
    features: { tokens: true, dex: false, walletHistory: false, mainnet: false },
    notes: ["Testnet assets have no monetary value.", "Settles to HyperEVM Testnet (chain 998)."],
    color: "#4fb39a",
  },
  {
    id: 999,
    slug: "hyperevm",
    name: "HyperEVM",
    shortName: "HyperEVM",
    testnet: false,
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: ["https://rpc.hyperliquid.xyz/evm"],
    wsUrls: [],
    explorerUrl: "https://hyperevmscan.io",
    confirmations: 1,
    logBlockRange: 1_000,
    avgBlockTimeMs: 1_000,
    stablecoins: [],
    dexes: [],
    indexing: [{ kind: "etherscan-v2" }],
    features: { tokens: true, dex: false, walletHistory: true, mainnet: true },
    notes: [
      "Hyperliquid's EVM and Elysium's settlement layer.",
      "The public RPC is rate-limited; set RPC_URL_HYPEREVM for production.",
      "Wrapped HYPE and DEX factories are not configured until verified from official sources.",
    ],
    color: "#97fce4",
  },
  {
    id: 56,
    slug: "bsc",
    name: "BNB Smart Chain",
    shortName: "BSC",
    testnet: false,
    nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
    rpcUrls: ["https://bsc-dataseed.bnbchain.org", "https://bsc-rpc.publicnode.com"],
    wsUrls: ["wss://bsc-rpc.publicnode.com"],
    explorerUrl: "https://bscscan.com",
    confirmations: 15,
    logBlockRange: 1_000,
    avgBlockTimeMs: 750,
    wrappedNative: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    stablecoins: [
      { address: "0x55d398326f99059fF775485246999027B3197955", symbol: "USDT", decimals: 18 },
      { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", symbol: "USDC", decimals: 18 },
    ],
    multicall3: MULTICALL3,
    dexes: [
      {
        id: "pancake-v2",
        name: "PancakeSwap V2",
        kind: "uniswap-v2",
        factory: "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73",
        router: "0x10ED43C718714eb63d5aA57B78B54704E256024E",
        feeBps: 25,
      },
      {
        id: "pancake-v3",
        name: "PancakeSwap V3",
        kind: "uniswap-v3",
        factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865",
      },
    ],
    indexing: [{ kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#f0b90b",
  },
  {
    id: 1,
    slug: "ethereum",
    name: "Ethereum",
    shortName: "Ethereum",
    testnet: false,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"],
    wsUrls: ["wss://ethereum-rpc.publicnode.com"],
    explorerUrl: "https://etherscan.io",
    confirmations: 12,
    logBlockRange: 500,
    avgBlockTimeMs: 12_000,
    wrappedNative: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    stablecoins: [
      { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", symbol: "USDC", decimals: 6 },
      { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", symbol: "USDT", decimals: 6 },
    ],
    multicall3: MULTICALL3,
    dexes: [
      {
        id: "uniswap-v2",
        name: "Uniswap V2",
        kind: "uniswap-v2",
        factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f",
        router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
        feeBps: 30,
      },
      { id: "uniswap-v3", name: "Uniswap V3", kind: "uniswap-v3", factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984" },
    ],
    indexing: [{ kind: "blockscout", apiUrl: "https://eth.blockscout.com/api" }, { kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#8a92b2",
  },
  {
    id: 8453,
    slug: "base",
    name: "Base",
    shortName: "Base",
    testnet: false,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
    wsUrls: ["wss://base-rpc.publicnode.com"],
    explorerUrl: "https://basescan.org",
    confirmations: 10,
    logBlockRange: 1_000,
    avgBlockTimeMs: 2_000,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    stablecoins: [{ address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 }],
    multicall3: MULTICALL3,
    dexes: [
      { id: "uniswap-v2", name: "Uniswap V2", kind: "uniswap-v2", factory: "0x8909Dc15e40173Ff4699343b6eB8132c65e18eC6", feeBps: 30 },
      { id: "uniswap-v3", name: "Uniswap V3", kind: "uniswap-v3", factory: "0x33128a8fC17869897dcE68Ed026d694621f6FDfD" },
    ],
    indexing: [{ kind: "blockscout", apiUrl: "https://base.blockscout.com/api" }, { kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#0052ff",
  },
  {
    id: 42161,
    slug: "arbitrum",
    name: "Arbitrum One",
    shortName: "Arbitrum",
    testnet: false,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    wsUrls: ["wss://arbitrum-one-rpc.publicnode.com"],
    explorerUrl: "https://arbiscan.io",
    confirmations: 1,
    logBlockRange: 2_000,
    avgBlockTimeMs: 250,
    wrappedNative: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    stablecoins: [{ address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", symbol: "USDC", decimals: 6 }],
    multicall3: MULTICALL3,
    dexes: [
      { id: "uniswap-v2", name: "Uniswap V2", kind: "uniswap-v2", factory: "0xf1D7CC64Fb4452F05c498126312eBE29f30Fbcf9", feeBps: 30 },
      { id: "uniswap-v3", name: "Uniswap V3", kind: "uniswap-v3", factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984" },
    ],
    indexing: [{ kind: "blockscout", apiUrl: "https://arbitrum.blockscout.com/api" }, { kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#28a0f0",
  },
  {
    id: 10,
    slug: "optimism",
    name: "OP Mainnet",
    shortName: "Optimism",
    testnet: false,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com"],
    wsUrls: ["wss://optimism-rpc.publicnode.com"],
    explorerUrl: "https://optimistic.etherscan.io",
    confirmations: 10,
    logBlockRange: 1_000,
    avgBlockTimeMs: 2_000,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    stablecoins: [{ address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", symbol: "USDC", decimals: 6 }],
    multicall3: MULTICALL3,
    dexes: [
      { id: "uniswap-v2", name: "Uniswap V2", kind: "uniswap-v2", factory: "0x0c3c1c532F1e39EdF36BE9Fe0bE1410313E074Bf", feeBps: 30 },
      { id: "uniswap-v3", name: "Uniswap V3", kind: "uniswap-v3", factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984" },
    ],
    indexing: [{ kind: "blockscout", apiUrl: "https://optimism.blockscout.com/api" }, { kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#ff0420",
  },
  {
    id: 137,
    slug: "polygon",
    name: "Polygon PoS",
    shortName: "Polygon",
    testnet: false,
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
    rpcUrls: ["https://polygon-rpc.com", "https://polygon-bor-rpc.publicnode.com"],
    wsUrls: ["wss://polygon-bor-rpc.publicnode.com"],
    explorerUrl: "https://polygonscan.com",
    confirmations: 32,
    logBlockRange: 1_000,
    avgBlockTimeMs: 2_000,
    wrappedNative: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    stablecoins: [{ address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", symbol: "USDC", decimals: 6 }],
    multicall3: MULTICALL3,
    dexes: [
      { id: "quickswap-v2", name: "QuickSwap V2", kind: "uniswap-v2", factory: "0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32", feeBps: 30 },
      { id: "uniswap-v3", name: "Uniswap V3", kind: "uniswap-v3", factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984" },
    ],
    indexing: [{ kind: "blockscout", apiUrl: "https://polygon.blockscout.com/api" }, { kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#8247e5",
  },
  {
    id: 43114,
    slug: "avalanche",
    name: "Avalanche C-Chain",
    shortName: "Avalanche",
    testnet: false,
    nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 },
    rpcUrls: ["https://api.avax.network/ext/bc/C/rpc", "https://avalanche-c-chain-rpc.publicnode.com"],
    wsUrls: ["wss://avalanche-c-chain-rpc.publicnode.com"],
    explorerUrl: "https://snowtrace.io",
    confirmations: 1,
    logBlockRange: 2_000,
    avgBlockTimeMs: 2_000,
    wrappedNative: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7",
    stablecoins: [{ address: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", symbol: "USDC", decimals: 6 }],
    multicall3: MULTICALL3,
    dexes: [
      { id: "traderjoe-v1", name: "Trader Joe V1", kind: "uniswap-v2", factory: "0x9Ad6C38BE94206cA50bb0d90783181662f0Cfa10", feeBps: 30 },
      { id: "uniswap-v3", name: "Uniswap V3", kind: "uniswap-v3", factory: "0x740b1c1de25031C31FF4fC9A62f554A55cdC1baD" },
    ],
    indexing: [{ kind: "etherscan-v2" }],
    features: { tokens: true, dex: true, walletHistory: true, mainnet: true },
    color: "#e84142",
  },
];
