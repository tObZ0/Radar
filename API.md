# RADAR HTTP API

Base path: `/api`. All responses are JSON:

```jsonc
{ "ok": true,  "data": …, "meta": { "source": "…", "cursor": "…|null", … } }
{ "ok": false, "error": { "code": "INVALID_INPUT", "message": "…", "details": … } }
```

`bigint` values are serialized as decimal strings, and raw token amounts are integer strings. `Measured` fields have the shape `{available:true,value,source}` or `{available:false,reason}`.

**Status codes:** 400 `INVALID_INPUT` / `UNSUPPORTED_CHAIN` / `INVALID_JSON` · 401 `UNAUTHENTICATED` / `AUTH_FAILED` · 403 `LIMIT_REACHED` / `BAD_ORIGIN` · 404 `NOT_FOUND` / `NOT_A_CONTRACT` / `TX_NOT_FOUND` · 409 `DUPLICATE` · 422 `NOT_ERC20` / `NOT_A_POOL` · 429 `RATE_LIMITED` · 502 `RPC_UNAVAILABLE` / `PROVIDER_ERROR` / `UPSTREAM_UNAVAILABLE` · 503 `PROVIDER_NOT_CONFIGURED` · 504 `TIMEOUT`.

**Conventions:** `:chain` is a slug (`bsc`) or numeric id (`56`). `:address` must be a valid address; a mixed-case address must also pass the checksum. Rate limits are per IP per route group per minute (column "RPM"). Paginated endpoints accept `limit` and `cursor` and return `meta.cursor`.

## Public

| Method & path | RPM | Description |
| --- | --- | --- |
| `GET /networks[?health=1]` | 60 | Registry (public fields only); `health=1` adds a live RPC check (chain id, head block, latency) |
| `GET /health` | 30 | DB, RPC per chain, Etherscan key configured, worker heartbeat, indexer checkpoints |
| `GET /search?q=&chain=` | 90 | Classifies an address (probed via RPC: wallet / token / pool / contract), a tx hash, or a symbol (indexed tokens) |
| `GET /tokens?chain=&q=&limit=&cursor=` | 60 | Tokens known to RADAR |
| `GET /tokens/:chain/:address` | 30 | Full token report: `metadata`, `market{pools,priceUsd,nativeUsd,totalLiquidityUsd}`, `fdvUsd`, `marketCapUsd` (always unavailable), `holders`, `contract`, `risk` |
| `GET /tokens/:chain/:address/transfers?blocks=` | 30 | Transfer logs in a recent block window (≈10 min by default, max 20k blocks) |
| `GET /tokens/:chain/:address/chart?interval=5m\|15m\|1h\|4h\|1d` | 60 | OHLC from indexed swaps in the most active indexed pool, plus USD volume buckets |
| `GET /wallets/:chain/:address` | 30 | `overview` (RPC), `nativeValueUsd`, `balances`, `activity`, `firstTx`, `counterparties`, `largeNative`, `pnl` (unavailable) |
| `GET /wallets/:chain/:address/activity?type=transactions\|transfers\|networks&cursor=&token=&from=&to=` | 40 | Paginated history from the explorer; `networks` = nonce + balance on every chain |
| `GET /liquidity/pools?chain=&token=&dex=&sort=new\|active` | 60 | Indexed pools with token metadata and event counts |
| `GET /liquidity/pools/:chain/:address` | 40 | Live pool state (v2 reserves or v3 slot0/liquidity/balances), whether the factory is registered, and indexed events |
| `GET /liquidity/events?chain=&pool=&token=&type=SWAP\|MINT\|BURN&minUsd=` | 60 | Indexed pool events. Signed amounts from the pool's perspective (+ in, − out) |
| `GET /whales?chain=&minUsd=&token=&kind=all\|swap\|transfer\|native&wallet=&before=` | 60 | Indexed movements with a USD value ≥ `minUsd` |
| `GET /contracts/:chain/:address` | 20 | Risk report (findings with severity/evidence/method/limitations/references, score breakdown), explorer facts, analysis history |
| `GET /replay/:chain/:address` | 10 | Rug Replay: block-by-block rebuild of a token's life from logs. Query: `window` (`1`/`6`/`24`/`72` hours, default 24), `anchor` (`deploy` default, or `latest`), optional `from`/`to` block numbers. Returns frames (pool price/liquidity in the quote asset, holders, top-10 and deployer share), notable events, key moments, early buyers, labelled insiders, a pattern verdict with evidence, sources and limitations. The window is shortened to stay inside the RPC request budget and `window.clamped` says so |
| `GET /deployers/:chain/:address` | 20 | Contracts created by an address. `relation`: `DIRECT` (verified) or `FACTORY_TRACE` (internal-tx trace); token metadata; indexed related pools |
| `GET /discover?view=new-pools\|new-tokens\|active\|volume\|liquidity-change\|transfers&chain=&hours=&minVolumeUsd=&verified=` | 60 | Rankings from indexed measurements, each with its `metric` |
| `GET /transactions/:chain/:hash` | 60 | Tx, receipt, fee, RADAR-decoded logs |
| `GET /transactions/recent?chain=&block=` | 60 | Transactions in the latest (or given) block |

## Auth (EIP-4361)

| Method & path | Description |
| --- | --- |
| `POST /auth/nonce` | `{nonce}`: 32 hex chars, single-use, 10-minute TTL |
| `POST /auth/verify` | Body `{message, signature}`. Sets the `radar_session` httpOnly cookie. Rejects replayed or unknown nonces, wrong domain or URI, stale `issuedAt`, expired messages and bad signatures |
| `GET /auth/session` | `{address, expiresAt}` or `null` |
| `POST /auth/logout` | Revokes the session server-side and clears the cookie |

## Authenticated (cookie session)

| Method & path | Description |
| --- | --- |
| `GET /me` · `PATCH /me` | Profile, wallets, sessions · merge preferences `{defaultChain, theme, inApp, webhookUrl (https), whaleMinUsd}` |
| `GET /watchlists` · `POST /watchlists {name}` | Lists with items (a `Default` list is created on first use) · create |
| `PATCH /watchlists/:id {name?, position?}` · `DELETE /watchlists/:id` | Rename/reorder · delete |
| `POST /watchlists/:id/items {kind: TOKEN\|WALLET\|POOL\|DEPLOYER, chain, address, label?, note?}` | Add an item (idempotent) |
| `PATCH /watchlists/items/:itemId {label?, note?, position?, watchlistId?}` · `DELETE …` | Edit / reorder / move · remove |
| `GET /alerts` · `POST /alerts` | Rules · create `{name, type, chain, target, params, cooldownSec?, enabled?}` with `params` validated per type |
| `PATCH /alerts/:id {name?, params?, cooldownSec?, enabled?}` · `DELETE /alerts/:id` | Edit (changing params resets evaluation state) · delete |
| `GET /alerts/history?rule=&cursor=` | Fired events with per-channel delivery status, attempts and last error |
| `GET /notifications` · `POST /notifications {ids?\|all}` | In-app inbox + unread count · mark read |

### Alert types and params

| Type | Target | Params |
| --- | --- | --- |
| `WALLET_TRANSFER` | wallet | `direction: any\|in\|out`, `minAmount?` (token units), `minUsd?` (stablecoin transfers), `token?` |
| `LARGE_SWAP` | token or pool | `minUsd` (required) |
| `LIQUIDITY_REMOVAL` | token or pool | `minUsd` (default 0) |
| `NEW_CONTRACT` | deployer | none. The first evaluation records a baseline |
| `OWNERSHIP_CHANGE` | contract | none. Reads `OwnershipTransferred` logs |
| `PRICE_MOVE` | token | `pct`, `windowMin` (5–10080) |
| `HOLDER_CONCENTRATION` | token | `top10ChangePct` (percentage points) |

### Webhook payload

```json
{ "id": "…", "rule": { "id": "…", "name": "…", "type": "LARGE_SWAP", "chainId": 56 },
  "title": "…", "body": "…", "payload": { "txHash": "0x…", "url": "https://bscscan.com/tx/0x…", … }, "triggeredAt": "…" }
```
