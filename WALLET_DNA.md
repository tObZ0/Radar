# Wallet DNA

**On-chain behavioral intelligence.** Wallet DNA answers one question: *what does this wallet's behaviour tell us about how it trades?* It rebuilds trades, positions and PnL from public transaction history. It then scores timing, discipline and consistency, assigns rule-based labels and maps relationships. Every conclusion links back to the transactions that support it.

It describes past behaviour in the analysed window. It does not predict what a wallet will do, and scores are never presented as guarantees.

- Web app: `apps/dna` (Next.js, port 3001)
- Engine and server pipeline: `packages/dna`
- Worker: `apps/worker/src/dna-main.ts` (BullMQ consumer, watch checks, stale-job cleanup; health on port 8788)
- Database: the `Dna*` models in `packages/db/prisma/schema.prisma` (migration `wallet_dna`)

## Quick start

```bash
pnpm install
cp .env.example .env && cp .env apps/dna/.env.local && cp .env packages/db/.env
docker compose up -d postgres redis
pnpm db:migrate
pnpm dev:dna            # http://localhost:3001  (DNA_JOB_MODE=inline: no worker needed)
pnpm dev:dna-worker     # optional: watch checks, and analysis jobs when DNA_JOB_MODE=queue
```

No provider keys are needed to evaluate the app. The **Demo network** (chain id `9999001`) generates deterministic synthetic wallets. Every demo profile carries a `DEMO DATA` badge and banner, demo transaction hashes are not linked to any explorer, and demo data is never mixed with live networks.

For live data, the explorer providers configured in `@radar/core` work without keys on Blockscout networks. You can also set `ALCHEMY_API_KEY`, `GOLDRUSH_API_KEY`, `MORALIS_API_KEY` and/or `ETHERSCAN_API_KEY`. DefiLlama prices and GeckoTerminal volume need no key.

## Architecture

```
browser ── apps/dna (Next.js) ── route() wrapper: rate limit · same-origin writes · workspace cookie · typed errors
                │
                ├─ POST /api/analyze ─► enqueueAnalysis ─► inline (setImmediate)  or  BullMQ "dna-analysis" ─► apps/worker dna-main
                │                                              │
                │                                     runAnalysisJob (packages/dna/server/pipeline.ts)
                │                                              │
                │        validate → network → history → classify → neighbors → price-enrichment
                │              → trading-metrics → behavioral-patterns → profile
                │                                              │
                │          HistorySource (alchemy | goldrush | moralis | explorer | demo)
                │          PriceSource = Composite(DefiLlama prices, cached; GeckoTerminal volumeChange, cached) | demo
                │                                              │
                └─ GET profile / trades / graph / compare / scanner ◄── DnaProfile (JSON + denormalised score columns)
```

**Separation of raw and derived data.** `DnaRawHistory` caches normalised provider output: transactions, token transfers, internal transfers and coverage. Its TTL is `DNA_RAW_TTL_MIN`, and it records the number of pages requested, so a deeper plan refetches. `DnaProfile` stores the derived profile with denormalised score and metric columns for ranking. `DnaSnapshot` keeps a history of profiles. `DnaPriceCache` caches hourly historical prices; misses are retried after 24 hours. It also stores post-entry volume ratios under `vol:{chainId}:{token}@{entryTs}` keys (the `usd` column holds the ratio); a ratio is only computed once its 7-day window has elapsed, so it is immutable, and confirmed misses are retried after 24 hours.

**The engine (`packages/dna/src`) is pure and deterministic.** The same history and prices always produce the same profile.

| Module | Role |
| --- | --- |
| `classify.ts` | Net per-asset deltas per transaction; swap detection; categories (swap, transfer, wrap, mint…) |
| `ledger.ts` | Swaps → trades (quote assets = native, wrapped native, stablecoins); FIFO lot ledger → positions, realised PnL, holding times, exit styles |
| `metrics.ts` | Wallet metrics; every value is a `MetricValue` with `value: number \| null` and a reason (null = unavailable, never zero) |
| `early.ts` | Early-entry analysis against each token's first recorded price |
| `scores.ts` | Six 0–100 scores with components, coverage, confidence, method and evidence |
| `behavior.ts` | Eight behaviour dimensions with metrics and linked transactions |
| `labels.ts` | Rule-based classification with explicit criteria and thresholds |
| `relationships.ts` | Observed and inferred relationship graph |
| `alerts.ts` | Snapshot diffing for watchlist alerts |
| `compare.ts` | Multi-wallet comparison |
| `profile.ts` | Orchestration with graceful degradation (a price failure leaves USD fields unavailable and adds a warning) |

**Jobs.** `DNA_JOB_MODE=inline` runs analyses inside the web process; this suits a single instance and is the default. `queue` uses BullMQ on `REDIS_URL` with the DNA worker as consumer. Jobs are claimed atomically, carry stage and progress, and record an `errorCode` on failure. The worker fails jobs that have been running too long. Concurrent requests for the same wallet join the active job, and a fresh profile younger than `DNA_PROFILE_TTL_MIN` is served without re-running.

**Freshness.** Every profile shows when it was computed, which providers supplied it, whether its history is complete, and its warnings.

## Data providers: evaluation

| Provider | Status | Strengths | Limitations |
| --- | --- | --- | --- |
| **Blockscout** (via `@radar/core`) | Implemented, default | Free, no key; transactions, token transfers and internal transactions per address | Per-network instance availability and rate limits vary; cursor pagination is slow for very active wallets |
| **Etherscan API V2** (via `@radar/core`) | Implemented | One key for many chains; `txlist`, `tokentx`, `txlistinternal` | 10,000-result window per query; free-tier rate limits; chain coverage depends on the account's plan |
| **Alchemy** `alchemy_getAssetTransfers` | Implemented (`ALCHEMY_API_KEY`) | Indexed external, internal and ERC-20 transfers in one call, 1,000 per page; fast neighbour lookups | Excludes failed transactions and zero-value contract calls; no fees; internal transfers are not available on every network; Robinhood Chain not supported |
| **DefiLlama coins API** | Implemented, default prices | Free; historical prices (`batchHistorical`, ±6h search window), current prices, first recorded price | Listed tokens only, so long-tail tokens are often unpriced; no volume data (GeckoTerminal supplies it) |
| **GoldRush (Covalent)** `transactions_v3` | Implemented (`GOLDRUSH_API_KEY`); tested against fixtures only | Transactions with fees, status and decoded logs, newest first (`links.prev` pagination); ERC-20 transfers read from `Transfer` logs (3-topic only, so NFTs are excluded); Bearer auth | Credit-based pricing. **No internal transfers**: coverage is marked `internalUnavailable`, so native received from contracts (swaps into ETH) is not visible and such sells lose their native leg. Token transfers in transactions GoldRush does not associate with the wallet are not seen. Robinhood Chain not supported |
| **Moralis** `wallets/{address}/history` | Implemented (`MORALIS_API_KEY`); tested against fixtures only | Native, ERC-20 and internal transfers (`include_internal_transactions`, falling back to `native_transfers`) with cursor pagination; fees and status | Moralis' decoded categories, summaries and PnL endpoints are **not used**: Wallet DNA classifies transactions and computes PnL itself so every number is explainable. Compute-unit pricing; Robinhood Chain not supported |
| **GeckoTerminal** public API | Implemented, default volume (`DNA_VOLUME_PROVIDER=geckoterminal`); fixture tests plus one live smoke check | Free, no key. Post-entry volume change: the token's top pool (`/networks/{net}/tokens/{addr}/pools`), then daily OHLCV of that pool; ratio of USD volume on the entry day and the 6 days after versus the 7 days before | ~30 requests/minute: requests are serialised and spaced 2.1s apart, 429s back off (Retry-After honoured), and at most `DNA_VOLUME_MAX_TOKENS` tokens (default 15, 2 requests each) are looked up per analysis. Uses today's top pool only, so volume on other pools or a pool that has since lost its rank is not counted. Unavailable (never zero) when the token has no pool, no volume before entry, or the entry is under 7 days old |
| **DEX subgraphs** | Not used | Pool-level swaps | Swaps are detected from the wallet's own transfers, which works across DEXes and aggregators |

Adding a provider means implementing `HistorySource` (`supports`, `fetch`, `neighbor`), `PriceSource` (`historical`, `current`, optionally `firstRecorded`, `volumeChange`) or `VolumeSource` (`volumeChange`, optionally `measure`). `historySourceFor()` and `priceSourceFor()` choose a provider per network; `CompositePriceSource` combines a price source with a separate volume source.

**History provider selection.** `DNA_HISTORY_PROVIDER=auto` (default) uses the first configured provider that supports the network, in the order Alchemy, GoldRush, Moralis, explorers. Setting it to `alchemy`, `goldrush`, `moralis` or `explorer` pins that provider and fails with a typed error when its key is missing or the network is unsupported. The Networks list and Settings page show the providers per network in preference order (the first is used).

**Networks.** Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Smart Chain, Avalanche and Robinhood Chain come from the shared chain registry (`DNA_NETWORK_ORDER`). A network is *live* when at least one history provider is configured for it. Robinhood Chain has explorer history but no historical price source yet, so its USD metrics, PnL and early-entry results are unavailable and the UI says so.

## Methodology

The full description is in the app at `/methodology`. In summary:

- **Trades.** Paying a quote asset (native, wrapped native or a verified stablecoin) for a token is a buy, and receiving one for a token is a sell. A token-for-token swap is recorded as a sell and a buy, and a quote-for-quote swap is a rotation, not a trade. USD value comes from the stablecoin leg, then the native leg multiplied by the native price, then the hourly market price. A trade that cannot be priced stays unpriced.
- **Positions.** A position opens on a buy. Tokens that only ever arrive by transfer, such as airdrops and spam, do not open positions. Lots are matched first-in, first-out (FIFO). A lot without cost basis makes the realised PnL of the sells that consume it unavailable. A position closes when less than 0.0001% of its peak quantity remains.
- **Scores.** Each score is a weighted mean of normalised components, shrunk toward 50 for small samples: `50 + (raw − 50)·n/(n+k)`. Confidence is *insufficient* below a minimum sample (no score is shown), then low, medium or high, and is capped at medium when history is partial. Each score shows coverage, sample size, its components, its method and its supporting transactions.
- **Early entry.** An entry is *early* when it falls within 14 days of the token's first recorded price. It is a *hit* when the price rose ≥ 50% within 30 days (7 days for recent entries). A wallet needs ≥ 5 early hits plus profitability criteria to be labelled **Smart Money Candidate**, so one trade never qualifies.
- **Relationships.** Observed links are direct transfers (excluding swap and wrap legs), the funding source, and wallets this wallet funded. Inferred links come from bounded neighbour expansion: a shared funder, common counterparties (Jaccard similarity), same-token buys within an hour on two or more occasions, and shared tokens. The UI draws them differently (solid grey versus dashed violet) and states that no link proves common ownership.
- **AI explanations** are optional. Claude receives only an evidence pack of computed metrics and evidence ids, and must answer as a JSON schema. Paragraphs that cite nothing, or cite ids that are not in the pack, are removed before display, and reports are cached per profile version. Without `ANTHROPIC_API_KEY` the feature is off and nothing else changes.

## Plans (freemium)

| | Free | Pro |
| --- | --- | --- |
| Live investigations per day | `DNA_FREE_DAILY_INVESTIGATIONS` (10) | unlimited |
| History depth (pages per stream) | `DNA_MAX_PAGES_FREE` (3) | `DNA_MAX_PAGES_PRO` (20) |
| Watchlist | 5 | 100 |
| Relationship graph, comparison, early-entry details, custom alert thresholds, all 8 behaviour dimensions, AI reports | Demo network only | yes |

The free investigation limit is consumed only when a new live analysis actually runs; cached profiles and the demo network do not count. Usage is counted atomically per workspace per day. A workspace is an anonymous httpOnly cookie, and only its SHA-256 hash is stored.

**Billing.** `DnaSubscription` drives the plan: only a Pro subscription that is `active` or `trialing` and within its period grants Pro. Otherwise the workspace's own plan applies, which defaults to `DNA_DEFAULT_PLAN`; set it to `PRO` for a private instance. An operator can also grant Pro by inserting an active subscription row. Without Stripe configured, `billingProvider()` returns `null`, Settings says billing is not configured, and no payment flow is shown.

### Stripe billing

Stripe is the bundled `BillingProvider` (`packages/dna/src/server/stripe.ts`). It calls Stripe's REST API with `fetch`, without the Stripe SDK. **No card data ever touches this server.** Customers pay on Stripe-hosted Checkout and manage their subscription in the Stripe-hosted Billing Portal. The database stores only the Stripe customer and subscription ids, the plan, the status, the period end and processed event ids.

Setup:

1. In Stripe, create a product with a recurring price for Pro, and copy the price id (`price_…`) into `STRIPE_PRICE_PRO`.
2. Set `STRIPE_SECRET_KEY` (`sk_…`, or a restricted `rk_…` key with write access to Checkout Sessions and Billing Portal sessions and read access to Subscriptions).
3. Set `DNA_APP_URL` to the app's public origin. Checkout returns to `/settings?billing=success|cancel`, and the portal returns to `/settings`.
4. Configure the Customer Portal in the Stripe dashboard (Settings → Billing → Customer portal): allow cancellation and payment-method updates.
5. Add a webhook endpoint at `<DNA_APP_URL>/api/billing/webhook` and put its signing secret (`whsec_…`) in `STRIPE_WEBHOOK_SECRET`. Enable these events:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`

   For local testing: `stripe listen --forward-to localhost:3001/api/billing/webhook`, using the `whsec_…` it prints.

Billing is enabled only when all four variables are set. Settings then shows **Upgrade to Pro** (POST `/api/billing/checkout` creates a subscription-mode Checkout Session with `client_reference_id` set to the workspace id, and reuses the workspace's Stripe customer when known) or **Manage billing** (POST `/api/billing/portal`). It also shows the subscription status and period end, and a message after returning from Checkout.

Webhook handling:

- The route reads the raw body and verifies `Stripe-Signature`: HMAC-SHA256 over `${t}.${rawBody}` with the signing secret, a constant-time comparison against every `v1` value, and a 5-minute timestamp tolerance. The route is not wrapped in `route()`, so it has no same-origin check and no workspace cookie; the signature is its only authentication. Invalid signatures get `400`, and processing errors get `500` so that Stripe retries.
- **Idempotency.** Each event id is inserted into `DnaBillingEvent` in the same transaction as its effect (`ON CONFLICT DO NOTHING`). Replays and concurrent duplicate deliveries change nothing.
- **Ordering.** The subscription row keeps the `created` time of the newest applied event (`providerEventAt`), and older events are ignored. Events created in the same second are applied only if they do not move the subscription back to an earlier lifecycle stage. A canceled subscription id is never revived. A late cancellation of a replaced subscription does not affect the workspace's newer subscription. `checkout.session.completed` fetches the subscription from Stripe so that the state is current. `invoice.payment_failed` marks an active subscription `past_due`, which removes Pro until a later `customer.subscription.updated` reports it `active` again.
- The plan is `PRO` only when a subscription item uses `STRIPE_PRICE_PRO`. Both subscription shapes are supported: period end on the subscription (older API versions) or on its items (newer API versions).

## Security

- The app never requests wallet connections, signatures, private keys or seed phrases. Input that looks like a private key or seed phrase is refused **in the browser before any request**, and refused again server-side.
- Provider and AI keys are server-side environment variables, validated with zod in `dnaConfig()`.
- Every route validates its input with zod (addresses, network slugs, filters, thresholds) and applies per-IP rate limits, which use Redis when available and memory otherwise. Buckets are keyed per route family, method and limit.
- Write routes reject cross-origin requests. Security headers include a strict CSP and `frame-ancestors 'none'`.
- Provider output is normalised (lowercased addresses, decimal strings, bounded token metadata) before use, and React escapes all rendered text. Provider failures map to typed errors and graceful degradation, never to fabricated values.

## Phases and status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture, schema, design system | Done |
| 2 | Provider layer (explorer, Alchemy, GoldRush, Moralis, DefiLlama, GeckoTerminal, demo), caching, retries, pagination | Done; live providers tested with mocked HTTP only, GeckoTerminal also smoke-checked live (see Limitations) |
| 3 | Engine: classification, ledger, metrics, scores, behaviour, labels, early entry | Done; 16 engine tests |
| 4 | Pipeline, jobs, plans, watchlist alerts, AI layer | Done; 9 integration tests against PostgreSQL |
| 9 | Stripe billing (Checkout, Billing Portal, signed idempotent webhooks) | Done; 18 tests (signature, config, mocked Stripe HTTP, event transitions against PostgreSQL) |
| 5 | API routes | Done |
| 6 | UI: all ten sections plus Methodology | Done |
| 7 | E2E (Playwright, demo network) | Done; 8 tests |
| 8 | Docs, Docker, CI | Done |

## Tests

```bash
pnpm --filter @radar/dna test          # engine, sources (mocked HTTP), server and billing integration (needs PostgreSQL; Stripe HTTP is mocked)
pnpm --filter @radar/dna-web build && pnpm test:e2e:dna
```

## Known limitations

- **Live providers were not exercised end to end in development.** The Blockscout, Etherscan, Alchemy, DefiLlama, GoldRush and Moralis adapters were tested against mocked responses shaped like the providers' documented payloads, not against the live APIs (no keys were available). Verify them with real keys before relying on live results. The GeckoTerminal volume adapter passed one live smoke check (PEPE on Ethereum: top pool found, daily candles read, ratio computed).
- History depth is capped per plan. Very active wallets are analysed over their most recent window, and the profile is marked *partial history*.
- Aggregator and multi-hop swaps are reduced to net deltas. LP positions, lending, bridging, perps and NFTs are not modelled as trades.
- Token "age" is measured from DefiLlama's first recorded price, not the deployment block. Unlisted tokens have no age and no early-entry evaluation.
- Post-entry volume change uses the token's current top pool on GeckoTerminal only, and at most `DNA_VOLUME_MAX_TOKENS` tokens per analysis; other entries report it as unavailable. With `DNA_VOLUME_PROVIDER=none` it is unavailable everywhere.
- The Overview, Scanner and Explorer cover wallets profiled on this instance, not whole chains.
- Inferred relationships depend on the neighbours expanded (`DNA_NEIGHBORS`), and the funding source is the earliest inbound native transfer *within the fetched window*.
- Inline job mode suits a single web instance; use queue mode with the worker for multiple instances.
