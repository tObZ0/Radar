# RADAR — Project overview and architecture

## What RADAR is

RADAR is an onchain intelligence terminal for EVM networks. Users paste an address or transaction hash. RADAR shows what the chain and named data providers report about it: token metadata and markets, wallet balances and history, DEX liquidity events, contract risk indicators, deployer history, and large movements. Signed-in users can keep watchlists and alert rules. Background workers evaluate those rules.

Core rule: **every metric comes from a real source or a documented calculation**. The `Measured<T>` type (`packages/core/src/errors.ts`) holds either `{available: true, value, source}` or `{available: false, reason}`. The UI renders the second case as an unavailable state and never as zero.

## Architecture

```
                 ┌──────────────────────────── Browser ───────────────────────────┐
                 │ Next.js app (React 19, TanStack Query, wagmi + RainbowKit)      │
                 │ SIWE (EIP-4361) sign-in · no keys ever requested                │
                 └───────────────┬────────────────────────────────────────────────┘
                                 │ same-origin JSON API (/api/*)
┌────────────────────────────────▼───────────────────────────────┐
│ apps/web — Next.js route handlers (Vercel serverless)          │
│  Zod validation · rate limiting (Redis or memory) · TTL cache  │
│  structured logs (pino) · typed provider errors → HTTP codes   │
└──────┬───────────────────────┬──────────────────────┬──────────┘
       │ @radar/core           │ @radar/db (Prisma)   │
       ▼                       ▼                      │
 JSON-RPC (viem, fallback,   PostgreSQL (Neon)  ◄─────┘
 batching, multicall3)          ▲
 Explorer APIs (Blockscout,     │ idempotent writes, checkpoints
 Etherscan V2), GoPlus          │
       ▲                       │
       │                ┌──────┴─────────────────────────────────────────┐
       └────────────────┤ apps/worker — persistent Node process           │
                        │  ChainIndexer per chain (scoped, resumable)     │
                        │   · factory PairCreated/PoolCreated → pools     │
                        │   · Swap/Mint/Burn for tracked pools            │
                        │   · Transfer logs for watched wallets/tokens    │
                        │   · optional native-transfer block scan         │
                        │   · reorg detection + rollback                  │
                        │  AlertEvaluator (every 30s) → AlertEvent        │
                        │  BullMQ (Redis) webhook delivery w/ retries     │
                        │  /health endpoint + heartbeat + RPC health      │
                        └─────────────────────────────────────────────────┘
```

### Packages

- **`@radar/chains`**: the static registry (`registry.ts`) plus `resolveChain()` env overrides (RPC, WS, explorer, wrapped native, DEX list). To add a chain, add a registry entry. Code changes are needed only when the chain uses a new DEX model.
- **`@radar/core`**:
  - `rpc.ts`: viem clients with fallback transports, timeouts, retries, JSON-RPC batching, and multicall only where Multicall3 is registered.
  - `token.ts`: ERC-20 metadata, including bytes32 name/symbol fallback.
  - `pricing.ts`: pool discovery through `getPair`/`getPool` against wrapped native and registered stables. USD price comes from the deepest pool. A pool must hold at least $1,000 to produce a price.
  - `decode.ts`: event decoding with topic constants tested against keccak.
  - `logs.ts`: chunked `eth_getLogs` that halves the range when a provider complains.
  - `risk.ts`: bytecode PUSH4 selector scan, EIP-1967/1167 proxy detection, owner state, holder concentration, liquidity depth, optional GoPlus cross-check, and a transparent score.
  - `providers/`: explorer adapters (Blockscout v2, Etherscan V2).
  - `analysis.ts`: the aggregate token report.
  - `replay.ts`: Rug Replay. Finds the deployment block (explorer creation tx, else `eth_getCode` binary search), fetches token and pool logs for the window in parallel chunks under a request budget, then replays them one transaction at a time. Pool state comes from `Sync` (v2) or `Swap` + transfers (v3); balances, supply and holders come from `Transfer`. It labels insiders (deployer, owner, liquidity provider, pre-launch recipients) and snipers, detects key moments (liquidity pulls, post-launch mints, insider dumps, 90% collapses), and names a pattern. Values are in the pool's quote asset because there is no historical USD source.
- **`@radar/db`**: Prisma schema (`prisma/schema.prisma`). Ingestion helpers use natural keys `(chainId, txHash, logIndex)` with `skipDuplicates`, so replays are no-ops. `rollbackFrom()` deletes everything at or above a block in a single transaction.
- **`apps/worker`**: `indexer.ts`, `alerts.ts`, `delivery.ts`, `main.ts`.
- **`apps/web`**: pages under `src/app/app/*`, the API under `src/app/api/*`, the design system under `src/components/ui` and `src/components/radar`.

### Data-source rules

| Data | Source | Fallback |
| --- | --- | --- |
| Token name/symbol/decimals/supply | Contract via RPC | none; shows an error |
| Price, liquidity, FDV | DEX pools via RPC on registered DEXes | unavailable |
| Market cap (circulating) | **not computed**: no onchain circulating supply | always unavailable |
| Holders, holder count | Blockscout | unavailable (Etherscan holder lists need a paid plan) |
| Verification, creator | Blockscout → Etherscan V2 | unavailable |
| Wallet balances | Token set from explorer history, balances re-read via `balanceOf` | unavailable |
| Wallet history / first tx | Explorer | unavailable |
| Wallet PnL | **not computed**: no cost-basis data | always unavailable |
| Pool events, whales, discovery | RADAR indexer (database) | empty state |
| Price chart | Execution prices of indexed swaps | empty state |
| Rug Replay | Token + pool logs over RPC for the window; deployment from explorer or `eth_getCode` search | holder stats unavailable unless the window starts at deployment; quote-asset values only |

### Security model

- SIWE: 128-bit single-use nonces, consumed atomically. The server checks domain, URI origin, version, `issuedAt` freshness (10 min) and expiry. EOA signatures are verified locally, with an ERC-1271/6492 fallback over RPC.
- Sessions: an opaque 256-bit token in an `httpOnly`, `SameSite=Lax` cookie that is `Secure` in production. Only its SHA-256 hash is stored. Sessions expire, and logout revokes them server-side.
- State-changing authenticated requests reject cross-origin `Origin` headers.
- RPC and API keys are server-side only. The browser never receives `RPC_URL_*` or `ETHERSCAN_API_KEY`.
- Security headers: `nosniff`, `X-Frame-Options: DENY`, referrer and permissions policies.
- Webhooks: HTTPS only, 8s timeout. A delivery is marked `DELIVERED` only on a 2xx response.

### Design system

Forest green (`--primary`) on charcoal (dark) or off-white (light). Tokens are defined in `apps/web/src/app/globals.css`. Editable SVG brand assets are `apps/web/public/brand/radar-icon.svg` and `radar-wordmark.svg`. The wordmark letterforms are drawn as strokes, so they do not depend on a font.
