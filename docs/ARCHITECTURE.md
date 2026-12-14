# Architecture

```
            Bitcoin Core RPC ─┐
 Esplora (mempool.space) ─────┼─► worker ──► PostgreSQL ◄── web (Next.js API + pages) ◄── browser
       Magic Eden (market) ───┘      │            ▲              │        ▲ SSE /api/stream
                ord (optional) ──────┘            │              └─► Redis (rate limits, caches)
                                                  │
                     webhook / Telegram ◄── deliveries        Claude API ◄── /api/analyst
```

## Components

### `packages/protocol`
A TypeScript port of the Runes rules as implemented by `ord`. It covers:
- runestone decoding (LEB128 varints, tags, flags, edicts) and every cenotaph condition
- rune name encoding and the reserved-name and minimum-length schedule
- the commitment check: the etching input must reveal the rune name's commitment in a taproot script spend with at least 6 confirmations
- mint terms (cap, amount, height and offset windows), edict allocation, pointers and burns
- the hard-coded genesis rune UNCOMMON•GOODS (`1:0`)

The balance engine is pure and storage-agnostic. It takes a block plus a store interface for unspent rune outputs and returns the block's etchings, mints, transfers, burns and per-address deltas.

Only outputs that carry runes are tracked. A Bitcoin transaction counts as rune activity only when it carries a runestone or spends a rune-bearing output. Ordinary BTC transfers are never treated as rune transfers.

### `apps/worker`
A long-running process (do not run it on serverless) made of independent loops, each with its own error isolation:

| Loop | Interval | Work |
| --- | --- | --- |
| `index` | `INDEX_INTERVAL_MS` (15s) | Fetch new blocks, run the engine and persist each block in one transaction: outputs, txs, address deltas, holdings and rune aggregates. |
| `alerts` | `ALERT_INTERVAL_MS` (20s) | Evaluate enabled rules over blocks indexed since each rule's last checked height. |
| `delivery` | 10s | Send pending webhook and Telegram deliveries. Retries back off exponentially (30s·2ⁿ), with a capped number of attempts. |
| `market` | `MARKET_INTERVAL_MS` (5m) | Fetch market quotes for the most active runes. Failures mark the provider unhealthy; they never write placeholder prices. |
| `integrity` | 15m | When `ORD_URL` is set, cross-check supplies against an ord server. |
| `heartbeat` | 15s | Write liveness and job status, which the status page reads. |

The worker also serves `GET /health` on `WORKER_PORT`.

**Reorgs:** each new block's parent hash is compared with the stored tip. On a mismatch the worker walks back to the fork point and rolls back exactly. Spent outputs are restored, created outputs are removed, and holdings and rune aggregates are recomputed for the affected runes.

**Recovery:** state lives entirely in Postgres. Each block commits atomically, so a crash mid-block resumes cleanly from the last committed height. HTTP reads retry with backoff, including bodies that drop mid-transfer, and RPC calls retry on transient failures.

**Index modes:**
- `full` starts at 840000 and produces exact supplies and holder sets for every rune.
- `window` starts `INDEX_WINDOW_BLOCKS` below the tip. Runes etched before the start are stored with `complete = false`, and everything derived from them is labelled partial coverage.

### `packages/intel`
Shared read logic, used by both the API and the AI analyst:
- **Queries:** rune lists and filters, rune detail, holders, keyset-paginated activity, time series, flows, wallet profiles, smart money, compare, overview. Time windows are anchored to the latest indexed block, not the wall clock, so a lagging index never shows a misleadingly empty "last 24h".
- **Classification:** explicit, threshold-based wallet labels with evidence (see `docs/DATA.md`).
- **Statistics:** concentration (HHI, Gini, top-N), spike detection and distribution buckets.
- **Alerts:** rule parameter schemas and evaluation, webhook URL validation and signing.
- **AI:** tool definitions, the grounding verifier and the analyst loop.

### `apps/web`
Next.js 15 (App Router) with React Query, Tailwind 4, Framer Motion, TradingView Lightweight Charts and d3-force.

API routes share one wrapper (`lib/server/api.ts`) that handles:
- session lookup
- same-origin enforcement on writes
- rate limiting (Redis, falling back to memory)
- zod validation
- error mapping and structured logging

Live updates use Server-Sent Events. `/api/stream` pushes the new tip and notification counts, and the client invalidates the affected queries.

### AI Rune Analyst
The analyst is a manual tool-use loop using the Anthropic SDK (default model `claude-opus-5-5`, adaptive thinking, configurable effort).
- **Tools:** the model gets 18 strict-schema, read-only tools over `packages/intel` queries. It cannot submit an answer until it has retrieved data.
- **Answer format:** every final answer arrives through a `submit_answer` tool with this structure: direct answer, facts (each citing a tool call), interpretation, metrics, transactions, wallets, time period and unavailable items.
- **Grounding verifier:** before display, the verifier drops uncited facts and metrics. It also removes transaction ids and addresses that appear in no tool result, scrubs them from free text and reports what it removed.
- **Refusal fallback:** server-side refusal fallback is enabled (`fallbacks: "default"`), so a safety-classifier refusal is retried on a fallback model.
- **Logging:** questions and answers are logged to `AiQuery` per user.

## Database
PostgreSQL via Prisma. Main groups:
- **Index:** `IndexerState`, `Block`, `Rune`, `RuneOutput` (unspent and spent rune outputs), `RuneTx`, `AddressDelta`, `Holding`, `HolderSnapshot`
- **Market:** `BtcPrice`, `MarketQuote`, `ProviderHealth`
- **Users:** `User`, `Session`, `LoginAttempt`, `Watchlist`, `WatchlistItem`, `ResearchNote`, `AiQuery`
- **Alerts:** `AlertRule`, `AlertEvent`, `NotificationDelivery`
- **Ops:** `WorkerHeartbeat`

Amounts are stored as `NUMERIC(40,0)` base units (u128-safe) and travel as decimal strings in the API, so no float rounding occurs.
