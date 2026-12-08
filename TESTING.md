# Testing

## Running

```bash
# prerequisites: PostgreSQL + Redis running, migrations applied, DATABASE_URL in packages/db/.env and apps/web/.env.local
pnpm typecheck                         # all packages
pnpm test                              # unit + integration (vitest) for every package
pnpm --filter @radar/web build         # production build (needed before E2E)
pnpm test:e2e                          # Playwright (starts `next start` automatically)
LIVE_RPC=1 pnpm test:e2e               # also assert live mainnet data (needs outbound RPC/explorer access)
PW_CHROMIUM_PATH=/path/to/chromium pnpm test:e2e   # use a preinstalled browser
```

## What the suites cover

| Suite | Location | Real dependencies | Covers |
| --- | --- | --- | --- |
| Chain registry | `packages/chains/src/index.test.ts` | none | unique ids/slugs, all target chains present, slug/id resolution, testnet labelling, no unverified Robinhood DEX addresses, env overrides, address validity, **address/checksum validation**, tx hash detection |
| Event decoding | `packages/core/src/decode.test.ts` | none | topic0 constants = keccak(signature); decoding of ERC-20 Transfer (and ignoring ERC-721), v2 Swap/Mint/Burn/Sync, v3 Swap (signed), PairCreated, PoolCreated, OwnershipTransferred; malformed logs |
| Core on local EVM | `packages/core/test/core.integration.test.ts` | **in-process EVM (ganache) + contracts compiled by solc** | **token metadata retrieval**, NOT_A_CONTRACT / NOT_ERC20 errors, **balances**, wallet overview, DEX pricing from real reserves (incl. native USD via WETH/USD), refusing thin pools, risk analysis (mint/pause/blacklist/fee detection, renounced owner, EIP-1967 proxy + implementation scan, concentration, liquidity), chunked `eth_getLogs` + decoding |
| DB persistence | `packages/db/test/ingest.test.ts` | **PostgreSQL** | idempotent pool upsert, event dedupe on (chain, tx, logIndex), exact uint256 storage, reorg rollback of data + checkpoints |
| Worker | `apps/worker/test/worker.integration.test.ts` | **local EVM + PostgreSQL** | pool discovery from factory events, **liquidity event ingestion** with USD values, **indexer restart recovery** (resume from checkpoint, forced replay inserts 0), **reorg detection and rollback**, **alert evaluation** (wallet transfer, large swap, ownership change), dedupe across re-evaluation, cooldown, in-app delivery, webhook DELIVERED only on 2xx and FAILED after final attempt, native-transfer scan |
| Web unit | `apps/web/test/*.test.ts` | none | candle builder (OHLC from swap legs, volume), unit conversion and formatting |
| API E2E | `apps/web/e2e/api.spec.ts` | **production server + PostgreSQL** | network registry, **API errors** (400/401), **authentication**: full SIWE flow, replay, wrong signer, wrong domain, unknown nonce, expired message; **watchlist persistence across logout/re-auth**, cross-user isolation, **alert creation** + validation/edit/delete, preferences |
| UI E2E | `apps/web/e2e/ui.spec.ts` | production server | **landing navigation**, sidebar to every page, **network switching** (persisted), **token scanner**, **wallet scanner**, **global search** (tx hash, address), **wallet connection** through an EIP-6963/EIP-1193 provider signing real SIWE messages, **watchlist persistence** after refresh, **alert management**, watch toggle, sign-out, system status |
| Mobile E2E | `apps/web/e2e/mobile.spec.ts` | production server (Pixel 7 profile) | **mobile responsiveness**: no horizontal overflow on key pages, navigation drawer |

The local-EVM fixtures (`packages/core/test/contracts/Fixtures.sol`) are real Solidity contracts: ERC-20s, a risky token, a Uniswap-V2-compatible factory/pair that emits the canonical events, and an EIP-1967 proxy. They run on a real EVM. The tests do **not** mock RPC responses. They are not a substitute for mainnet verification (see below).

## Latest results (2026-10-23, build sandbox)

| Suite | Result |
| --- | --- |
| `pnpm typecheck` | ✅ all 5 packages |
| `@radar/chains` | ✅ 10 / 10 |
| `@radar/core` | ✅ 25 / 25 |
| `@radar/db` | ✅ 4 / 4 |
| `@radar/worker` | ✅ 9 / 9 |
| `@radar/web` unit | ✅ 5 / 5 |
| Playwright (desktop + mobile) | ✅ 28 / 28 |
| `next build` | ✅ |
| `prisma migrate deploy` (fresh DB) | ✅ |
| `pnpm audit --prod` | ✅ no known vulnerabilities (after upgrades + overrides) |

**Total: 81 automated tests passing.**

## Not yet verified (blocked in the build environment)

The sandbox's egress policy blocked all blockchain RPC and explorer hosts (`*.chain.robinhood.com`, `bsc-dataseed.bnbchain.org`, `*.publicnode.com`, `mainnet.base.org`, `*.blockscout.com`, `docs.robinhood.com`, …). So:

- **Live mainnet data has not been observed.** That covers WETH/WBNB metadata from the real contracts, live DEX prices, wallet history from Blockscout/Etherscan, holder lists, the GoPlus cross-check, and indexing of real PancakeSwap/Uniswap events. The code paths were exercised against a local EVM, and the provider adapters were written against the published API formats, but they have not been run against the real services.
- In the sandbox, the E2E tests assert the **error path**: the API returns 502 with no data, and the UI shows the error state, never fabricated numbers. With `LIVE_RPC=1` the same tests assert real WETH data instead. CI (`.github/workflows/ci.yml`) runs them that way.
- Robinhood Chain parameters are unconfirmed (see NETWORKS.md).

Run `LIVE_RPC=1 pnpm test:e2e` and start the worker against public chains in an environment with outbound access to close these gaps.

## Wallet DNA (2026-12-08, build sandbox)

| Suite | Command | Result |
| --- | --- | --- |
| Engine (classification, ledger, metrics, scores, labels, relationships, alerts, demo personas) | `pnpm --filter @radar/dna test` | 16 passed |
| Sources (Blockscout/Etherscan/Alchemy/DefiLlama adapters against mocked HTTP) | same | 7 passed |
| Server integration (pipeline, jobs, plan limits, subscriptions, watch alerts, input resolution, AI citation validation) against PostgreSQL | same | 9 passed |
| E2E (Playwright, production build, demo network) | `pnpm test:e2e:dna` | 8 passed |
| Typecheck, all packages | `pnpm -r typecheck` | clean |
| `next build` (apps/dna) | `pnpm --filter @radar/dna-web build` | clean |

Not verified: the live provider adapters against real APIs (no outbound network in the build environment), and the AI layer against the real Claude API (tested with a fake client). See WALLET_DNA.md → Known limitations.
