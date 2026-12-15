# Implementation checklist

Legend: ✅ implemented and covered by automated tests · 🟡 implemented, verified only against a local EVM or the error path (live provider not reachable from the build sandbox) · ⛔ blocked on an external dependency · ➖ intentionally not implemented

## Phase 1: Foundation
- ✅ Monorepo (pnpm workspaces): `apps/web`, `apps/worker`, `packages/{chains,core,db}`
- 🟡 Robinhood Chain research: values from third-party sources; official docs unreachable (NETWORKS.md)
- ✅ Chain registry with env overrides, feature flags, per-chain DEX/indexing config
- ✅ RPC layer: fallback transports, timeouts, retries, batching, multicall where registered
- ✅ Design system (tokens, dark/light themes), SVG icon + wordmark
- ✅ Landing page: all 12 sections; live network status from real RPC health
- ✅ App shell: sidebar, global search, network selector, wallet connect, notification center, theme toggle, mobile drawer
- ✅ Prisma schema + migration for every required model

## Phase 2: Core intelligence
- ✅ / 🟡 Token Radar: metadata, supply, verification, price (deepest pool, ≥ $1k liquidity), pools, FDV (separate from market cap, which is always unavailable), holders and concentration (Blockscout), recent transfers, ownership/mint/proxy, findings, candle chart from indexed swaps
- ✅ / 🟡 Wallet Radar: native balance, token balances (live `balanceOf`), history with network/token/date/direction filters, first observed tx (exact or labelled lower bound), activity on every chain, counterparties, large movements; PnL ➖ shown as unavailable (no cost-basis data)
- ✅ Global search: address classification via RPC, tx hashes, indexed symbols
- ✅ Error / empty / loading / unavailable states on every data view

## Phase 3: Advanced monitoring
- ✅ Liquidity Radar: pool discovery, swaps, adds, removals, reserves, pool detail (v2 and v3 adapters), filters, explorer links
- ✅ Whale Radar: large swaps, transfers and native transfers by USD threshold; filters; 15 s polling
- ✅ Risk Radar: owner, mint, blacklist, pause, fee, trading and exemption controls; EIP-1967 / beacon / EIP-1167 proxies; concentration; liquidity; GoPlus cross-check 🟡; transparent score. Each finding carries evidence, method, limitations and references
- ✅ / 🟡 Rug Replay (`/app/replay`): deployment discovery, windowed log replay under an RPC budget, per-frame pool price/liquidity/holders, insider and sniper labels, key moments, pattern verdict with evidence, early buyers, player with scrubber/moment markers/live feed. Verified on a local EVM; live chains 🟡
- ✅ / 🟡 Deployer Radar: direct vs factory-traced deployments, token detection, repeated symbols, related pools, follow-via-alert
- ✅ Discovery: new pools/tokens, most active, volume, liquidity change, transfer activity; network/age/volume/verification filters
- ✅ Indexing worker: checkpoints, resume, reorg rollback, chunked logs with adaptive range, idempotent ingestion, rate-limit-aware retries, heartbeat, `/health`, RPC health records
- ✅ Native-transfer scanning (opt-in per chain)

## Phase 4: User functionality
- ✅ SIWE (EIP-4361): single-use nonces, domain/URI/expiry/freshness checks, local + ERC-1271 verification, hashed session tokens, expiry, logout revocation, CSRF origin check
- ✅ Watchlists: multiple lists; add, remove, rename, reorder, move, label/note; persisted server-side
- ✅ Alerts: 7 rule types; create, edit, toggle, delete; history; dedupe; cooldown; in-app inbox; HTTPS webhooks via BullMQ with exponential retries; delivery status tracking
- ✅ Settings: default network, theme, notification channels, whale threshold, sessions, sign-out, system status
- ✅ $RADAR readiness: configurable address (`NEXT_PUBLIC_RADAR_TOKEN_ADDRESS`); plan-limit hook (`lib/server/limits.ts`); no token deployed, no token economics

## Phase 5: QA and production readiness
- ✅ 81 automated tests (TESTING.md); production build; clean dependency audit
- ✅ Docker (web, worker, compose), Vercel config, CI workflow
- ✅ Docs: PROJECT, NETWORKS, API, TESTING, DEPLOYMENT, `.env.example`

## Blocked dependencies / open items
| Item | Status | What's needed |
| --- | --- | --- |
| Live mainnet verification | ⛔ sandbox egress blocked | Run `LIVE_RPC=1 pnpm test:e2e` and the worker in an environment with RPC access |
| Robinhood Chain official confirmation | ⛔ docs host blocked | Confirm chain IDs, explorer and API, WETH, Multicall3 and DEX factories (NETWORKS.md checklist) |
| Robinhood DEX pricing / liquidity | ⛔ no verified addresses | Set `DEXES_ROBINHOOD` + `WRAPPED_NATIVE_ROBINHOOD` |
| Etherscan-only chains (BSC, Avalanche) wallet history | needs credential | `ETHERSCAN_API_KEY` (and a plan covering those chains) |
| WalletConnect wallets (mobile QR) | needs credential | `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`; without it, browser wallets + Coinbase Wallet only |
| Error reporting service | needs credential | Sentry DSN; hook points listed in DEPLOYMENT.md |
| Holder counts on Etherscan-only chains | provider limitation | Etherscan paid plan or a Blockscout instance |
| Historical USD pricing / PnL | ➖ not built | Needs a historical price source; the UI shows unavailable |

## Known limitations
- Discovery and whale rankings cover only what the worker indexes: pools on configured DEXes, plus watched wallets and tokens. They are not a global market view.
- USD values for pool events come from a stablecoin or wrapped-native leg. Pairs without one show amounts only.
- The capability scan finds known function signatures. Custom names with the same behaviour are not detected; each finding's limitations field says so.
- Holder concentration excludes burn addresses and discovered pools, but does not label exchanges, bridges or vesting contracts.
