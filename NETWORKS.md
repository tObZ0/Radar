# Networks

The source of truth is `packages/chains/src/registry.ts`. Operators can override it at runtime with environment variables (see `resolveChain()` and `.env.example`).

## Robinhood Chain research (priority network)

Researched on 2026-10-23. **The sandbox that built RADAR could not reach `docs.robinhood.com`, the Robinhood RPCs or the explorers**: its egress policy denied those hosts. The values below come from web search results, mostly third-party sites that agree with each other. They could not be confirmed from official docs or by live `eth_chainId` calls. Verify them before production (checklist at the end of this section).

| Item | Value used | Confidence / notes |
| --- | --- | --- |
| What it is | An Ethereum L2 network built by Robinhood, **separate from Robinhood's brokerage app** | stated in the UI and FAQ |
| Mainnet | Chain ID **4663** (`0x1237`) | multiple sources agree |
| Testnet | Chain ID **46630** (`0xb626`), labelled testnet everywhere in the UI | multiple sources agree |
| Gas token | ETH (18 decimals) | multiple sources agree |
| Mainnet RPC | `https://rpc.mainnet.chain.robinhood.com` (public, rate-limited) | multiple sources; production needs a dedicated provider (`RPC_URL_ROBINHOOD`) |
| Testnet RPC | `https://rpc.testnet.chain.robinhood.com` (rate-limited) | multiple sources |
| WebSocket | **not configured**: no source found | the indexer polls; set `WS_URL_ROBINHOOD` if one is published |
| Mainnet explorer | `https://explorer.mainnet.chain.robinhood.com` (default) | **sources conflict**: some list `robinhoodchain.blockscout.com`. Override with `EXPLORER_URL_ROBINHOOD` / `BLOCKSCOUT_API_ROBINHOOD` |
| Testnet explorer | `https://explorer.testnet.chain.robinhood.com` | sources agree |
| Indexing | Blockscout-style API assumed at `<explorer>/api` | unverified; if wrong, wallet history shows unavailable instead of wrong data |
| Docs | `docs.robinhood.com/chain`, contracts at `/chain/protocol-contracts` | single source; unreachable from sandbox |
| Wrapped ETH, Multicall3 | **not configured** | not verified. Set `WRAPPED_NATIVE_ROBINHOOD`; Multicall3 can be added to the registry once confirmed |
| DEX protocols / factories | **none configured** | not verified. Pricing, pools and liquidity events stay unavailable until `DEXES_ROBINHOOD` is set |
| Token standard | ERC-20 (EVM-equivalent) | token metadata, balances, transfers and risk analysis work from RPC alone |

What works on Robinhood Chain today: token metadata, wallet balance and nonce, transaction lookup, contract risk analysis (bytecode, proxy slots, owner), transfer logs, SIWE on chain 4663, watchlists, and ownership-change alerts. Wallet history depends on the explorer API. Anything that needs a DEX shows an explicit unavailable state.

**Before production, confirm:**
1. `eth_chainId` on each RPC returns `0x1237` / `0xb626`. `/api/health` and the Settings → System status panel already flag a mismatch.
2. The official explorer URL and its API base.
3. Canonical WETH and Multicall3 addresses.
4. Factory addresses of DEXes live on Robinhood Chain, from each protocol's official deployment list.

Sources consulted: [trustswap.com](https://trustswap.com/robinhood/network-details), [tangem.com](https://tangem.com/en/learning-hub/post/how-to-add-robinhood-chain-to-wallet/), [triport.io](https://triport.io/learn/robinhood-chain-testnet), [archliquid.com](https://www.archliquid.com/blog/robinhood-chain-network-configuration), [changenow.io](https://changenow.io/blog/what-is-robinhood-chain), [help.chaingpt.org](https://help.chaingpt.org/article/robinhood-built-a-blockchain-here-s-the-rpc-the-chain-id-and-what-launches-on-it), [weex.com](https://www.weex.com/learn/articles/robinhood-chain-explorer-how-to-find-the-official-one-i6djtunqtdj6qni6i6dtr5st).

## Elysium research (Kinetiq's Layer 2 for Hyperliquid)

Researched on 2026-11-27. As with Robinhood Chain, **the sandbox could not reach Kinetiq's RPCs or `rpc.hyperliquid.xyz`**, so nothing below was confirmed with a live `eth_chainId` call.

| Item | Value used | Confidence / notes |
| --- | --- | --- |
| What it is | Kinetiq's L2 that settles to HyperEVM and pays gas in HYPE. Mainnet launched 2026-11-09 | press coverage and provider docs agree |
| Not to confuse with | Vulcan Forged's "Elysium" chain (ids 1338/1339) | a test asserts 1338 is not registered |
| Mainnet | Chain ID **99901**, HYPE (18 decimals), ~100 ms blocks, 300 Mgas/s published target | Alchemy and CoinStats listings; some older provider pages predate the launch |
| Mainnet RPC | **none configured**: only keyed provider endpoints (Alchemy, Chainstack) were found | set `RPC_URL_ELYSIUM`; until then Elysium endpoints return `PROVIDER_NOT_CONFIGURED` (503) |
| Mainnet explorer | `https://elysium.kinetiq.xyz/explorer` | **unverified**, follows the testnet path. Override with `EXPLORER_URL_ELYSIUM` |
| Testnet | Chain ID **99801**, RPC `https://testnet-rpc.elysium.kinetiq.xyz`, explorer `https://elysium.kinetiq.xyz/testnet-explorer` | sources agree |
| HyperEVM (settlement) | Chain ID **999**, RPC `https://rpc.hyperliquid.xyz/evm`, explorer `hyperevmscan.io` | well known; WHYPE and DEX factories deliberately not configured |
| Wrapped HYPE, Multicall3, DEXes, indexer API | **not configured** | pricing and wallet history stay unavailable until verified |

The **Chain Pulse** page (`/app/pulse`, API `GET /api/pulse/:chain`) works from RPC alone, so it is the main Elysium view today: throughput against the 300 Mgas/s target, base fee in HYPE, new contract deployments and the most-called contracts and methods.

Sources consulted: [Alchemy: Elysium RPC](https://www.alchemy.com/rpc/elysium.md), [Chainstack: Elysium tooling](https://docs.chainstack.com/docs/elysium-tooling), [Chainstack: what is Elysium](https://chainstack.com/what-is-elysium/), [bitrue.com](https://bitrue.com/blog/what-is-elysium-kinetiq), [blocmates.com](https://www.blocmates.com/articles/what-is-elysium-how-does-it-fit-into-the-hyperliquid-economy), [crypto.news](https://crypto.news/elysium-launch-hypesium-creator-rewards/), [The Defiant](https://thedefiant.io/news/defi/kinetiq-opens-elysium-testnet-for-hyperliquid-focused-defi-apps).

## Registered networks

| Slug | Chain | ID | Gas | Confirmations | DEX adapters (factory) | Indexing providers |
| --- | --- | --- | --- | --- | --- | --- |
| `robinhood` | Robinhood Chain | 4663 | ETH | 1 | none (see above) | Blockscout-style (unverified) |
| `robinhood-testnet` | Robinhood Chain Testnet | 46630 | ETH | 1 | none | Blockscout-style |
| `elysium` | Elysium (Kinetiq) | 99901 | HYPE | 1 | none | none (RPC via `RPC_URL_ELYSIUM`) |
| `elysium-testnet` | Elysium Testnet | 99801 | HYPE | 1 | none | none |
| `hyperevm` | HyperEVM | 999 | HYPE | 1 | none | Etherscan V2 |
| `bsc` | BNB Smart Chain | 56 | BNB | 15 | PancakeSwap V2 `0xcA143Ce3…0c73`, PancakeSwap V3 `0x0BFbCF9f…1865` | Etherscan V2 |
| `ethereum` | Ethereum | 1 | ETH | 12 | Uniswap V2 `0x5C69bEe7…aA6f`, Uniswap V3 `0x1F98431c…F984` | Blockscout, Etherscan V2 |
| `base` | Base | 8453 | ETH | 10 | Uniswap V2 `0x8909Dc15…8eC6`, Uniswap V3 `0x33128a8f…FDfD` | Blockscout, Etherscan V2 |
| `arbitrum` | Arbitrum One | 42161 | ETH | 1 | Uniswap V2 `0xf1D7CC64…bcf9`, Uniswap V3 `0x1F98431c…F984` | Blockscout, Etherscan V2 |
| `optimism` | OP Mainnet | 10 | ETH | 10 | Uniswap V2 `0x0c3c1c53…74Bf`, Uniswap V3 `0x1F98431c…F984` | Blockscout, Etherscan V2 |
| `polygon` | Polygon PoS | 137 | POL | 32 | QuickSwap V2 `0x57573714…Ab32`, Uniswap V3 `0x1F98431c…F984` | Blockscout, Etherscan V2 |
| `avalanche` | Avalanche C-Chain | 43114 | AVAX | 1 | Trader Joe V1 `0x9Ad6C38B…Cfa10`, Uniswap V3 `0x740b1c1d…1baD` | Etherscan V2 |

Full addresses, wrapped-native tokens and the stablecoins treated as $1 are listed in `registry.ts`. They are the protocols' published deployments, and a unit test checks that each one is a valid address. Each chain's `logBlockRange` is conservative for public RPCs. Raise it when you use a dedicated provider.

## Per-chain capability flags

`features.tokens`, `features.dex`, `features.walletHistory` and `features.mainnet` control which panels show data and which show unavailable states. Testnets are badged everywhere.

## Adding a chain

1. Add a `ChainConfig` entry to `registry.ts`: id, slug, native currency, RPCs, explorer, confirmations, `logBlockRange`, wrapped native, stables, DEXes (`uniswap-v2` or `uniswap-v3` kinds) and indexing providers.
2. Use only addresses from official deployment lists.
3. Run `pnpm --filter @radar/chains test`.
4. Add the slug to `WORKER_CHAINS` to start indexing.

A DEX that is not a Uniswap v2/v3 fork needs a new adapter in `packages/core/src/pricing.ts` and `apps/worker/src/indexer.ts`.
