# Wallet DNA

**On-chain behavioral intelligence.** Wallet DNA answers one question: *what does this wallet's behaviour tell us about how it trades?* It rebuilds trades, positions and PnL from public transaction history. It then scores timing, discipline and consistency, assigns rule-based labels and maps relationships. Every conclusion links back to the transactions that support it.

It describes past behaviour in the analysed window. It does not predict what a wallet will do, and scores are never presented as guarantees.

- Web app: `apps/dna` (Next.js, port 3001)
- Engine and server pipeline: `packages/dna`
- Worker: `apps/worker/src/dna-main.ts` (BullMQ consumer, watch checks, alert delivery, stale-job cleanup; health on port 8788)
- Database: the `Dna*` models in `packages/db/prisma/schema.prisma` (migrations `wallet_dna`, `dna_billing`, `dna_alert_delivery`, `dna_accounts`)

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
| `defi.ts` | DeFi summary: receipt-token deposits and withdrawals per contract, liquidity adds, probable bridge transfers |
| `routed.ts` | Routed sells: finds token sends whose proceeds a router paid to another address (per-transaction lookups) |
| `ledger.ts` | Swaps → trades (quote assets = native, wrapped native, stablecoins); FIFO lot ledger → positions, realised PnL, holding times, exit styles |
| `metrics.ts` | Wallet metrics; every value is a `MetricValue` with `value: number \| null` and a reason (null = unavailable, never zero) |
| `early.ts` | Early-entry analysis against each token's first recorded price |
| `scores.ts` | Six 0–100 scores with components, coverage, confidence, method and evidence |
| `behavior.ts` | Eight behaviour dimensions with metrics and linked transactions |
| `labels.ts` | Rule-based classification with explicit criteria and thresholds |
| `relationships.ts` | Observed and inferred relationship graph |
| `alerts.ts` | Snapshot diffing for watchlist alerts (delivery to external channels is server-side: `server/delivery.ts`) |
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
- **Routed sells.** Trading bots and wallets run together often sell by sending a token into a router that pays the proceeds to *another* address, so the selling wallet's own history shows only a token leaving. A candidate is a transaction the wallet sent in which it lost exactly one token, by calling a contract other than that token. Its transfers are looked up on a Blockscout explorer, at most `DNA_PAYOUT_LOOKUPS` (newest first, 2 requests each). It counts as a sell only if quote assets (native, wrapped native or a stablecoin) were paid to a final recipient, meaning an address that receives in the transaction and never sends. That rule excludes routers and the pools of multi-hop swaps. The sale is valued at the sum of those payouts, including any bot fee, and the largest recipient becomes an observed "sale-proceeds recipient" link. Otherwise the send stays a transfer out, and the coverage notes say how many were not looked up. In a 25-wallet Ethereum sample, 13 of the 16 wallets with closed positions sold this way, and most paid two collector addresses.
- **Address-poisoning tokens.** Scam tokens forge transfers "from" a wallet to look-alike addresses so that victims copy the wrong address. Token transfers are ignored when the token is not a registered stablecoin or wrapped native token and either of these holds:
  - its symbol uses non-ASCII look-alike characters to imitate the native, wrapped-native or a stablecoin symbol (up to one substituted letter, e.g. `UСDT` with a Cyrillic С);
  - it is an ERC-20 named exactly like the native coin.

  The profile warns how many such tokens were ignored. In the 25-wallet sample, this removed 222 forged outgoing transfers from one wallet and 51 from another, along with their poisoner counterparties.
- **Deposits, withdrawals and bridges.**
  - **Deposit:** the only asset received is a receipt token minted (from the zero address) by the contract that took every asset sent. This covers Aave aTokens, Compound v3, ERC-4626 vault shares, Lido stETH and Uniswap v2 LP tokens.
  - **Withdraw:** the reverse, where the receipt is burned and its contract pays the assets out.
  - **Bonding-curve guard:** a single-asset flow also needs the receipt symbol to contain the asset symbol (aEthUSDC/USDC, stETH/ETH). Without this, token launches that mint on purchase would look like deposits; they stay buys.
  - **Bridge out:** a send that returned nothing on this network, through a method whose decoded name looks like a bridge deposit (`bridgeETHTo`, `depositTransaction`, `outboundTransfer`, `sendToL2`, `depositV3`, LI.FI `startBridgeTokensVia…`). It is labelled "probable", because the arrival on the other chain is not verified.

  None of these are trades. They move holdings like transfers, and the profile shows them in a *DeFi activity* panel. Before this, an Aave deposit and withdrawal counted as a buy and a sell of aUSDC.
- **Same address on other networks.** The profile header lists the address's stored live profiles on other networks, with headline figures, and offers to analyse the networks it has not been analysed on. Demo and live profiles are never listed together. Each network keeps its own profile and scores. Nothing is summed across chains, because prices, tokens and coverage differ.
- **Relationships.** Observed links are direct transfers (excluding swap and wrap legs), the funding source, and wallets this wallet funded. Inferred links come from bounded neighbour expansion: a shared funder, common counterparties (Jaccard similarity), same-token buys within an hour on two or more occasions, and shared tokens. The UI draws them differently (solid grey versus dashed violet) and states that no link proves common ownership.
- **AI explanations** are optional. Claude receives only an evidence pack of computed metrics and evidence ids, and must answer as a JSON schema. Paragraphs that cite nothing, or cite ids that are not in the pack, are removed before display, and reports are cached per profile version. Without `ANTHROPIC_API_KEY` the feature is off and nothing else changes.

## Deploying to Vercel

The web app deploys as a Vercel project with **Root Directory `apps/dna`**. `apps/dna/vercel.json` installs the monorepo with pnpm. Its build generates the Prisma client, applies migrations (`prisma migrate deploy`) and builds the app.

| Need | Use |
| --- | --- |
| PostgreSQL | Neon or any Postgres 16. The Neon integration sets `DATABASE_URL` (pooled, used at runtime) and `DATABASE_URL_UNPOOLED`; the build runs migrations over the unpooled URL when present. |
| Redis (optional) | Upstash. Set `REDIS_URL` to the `rediss://…` URL. Without it, rate limits are per instance. |
| Analyses | `DNA_JOB_MODE=inline` (default). Jobs run after the response through Next's `after()`; analysis routes allow 300 s (`maxDuration`). |
| Watch checks, alert delivery, stale jobs | `/api/cron/tick`, called by Vercel Cron with `CRON_SECRET`. The Hobby plan allows one run a day, so the shipped schedule is daily (`0 6 * * *`). On Pro, use `*/5 * * * *`. Alternatively, run the DNA worker (`Dockerfile.dna`) on a container host with `DNA_JOB_MODE=queue` and Redis, and leave `CRON_SECRET` unset. |
| History on Base, Arbitrum, Polygon | A provider key (`ALCHEMY_API_KEY` recommended). Their Blockscout instances challenge server IPs. |
| Required | `DATABASE_URL`, `DNA_APP_URL` (the deployment URL), `CRON_SECRET`, `NODE_ENV=production` (set by Vercel) |
| Optional | `ANTHROPIC_API_KEY`, `RESEND_API_KEY` with `DNA_EMAIL_FROM`, the Stripe keys, `DNA_TELEGRAM_BOT_TOKEN`, `ALCHEMY_API_KEY` / `GOLDRUSH_API_KEY` / `MORALIS_API_KEY` / `ETHERSCAN_API_KEY` |

Production refuses unsafe settings: `DNA_EMAIL_DEV_EXPOSE` and `DNA_WEBHOOK_ALLOW_LOOPBACK` are rejected. Without Resend, sign-in and email verification are refused instead of writing links or codes to the logs.

## Calibration

Score thresholds are checked against live profiles. `live-check` analyses real wallets: either sampled senders of DEX router transactions, or given addresses. With `--cached` and a high `DNA_RAW_TTL_MIN`, it re-scores stored histories without refetching. `calibrate-report` prints, for each score component, how often it is computable, its percentiles, and how often it sits at 0 or 100.

```bash
pnpm --filter @radar/dna live-check --network ethereum --sample 25 --out sample.json
DNA_RAW_TTL_MIN=100000 pnpm --filter @radar/dna live-check --network ethereum --cached 0xabc… 0xdef…
pnpm --filter @radar/dna calibrate-report --network ethereum
```

Ethereum, 53 wallets (December 2026; 25 sampled router traders plus earlier test wallets):

| Change | Why (observed) | Effect |
| --- | --- | --- |
| Activity trend and the *Activity change* finding need an observed history of at least 120 days | Most active wallets have only weeks of retrieved history. "No trades in the prior 90 days" made the trend 2× (score 100) for 37 of 41 wallets and labelled them "Recently reactivated" | Trend computable for 8 of 53. The others show "observed history shorter than 120 days" and the verdict "Baseline unavailable" |
| Consistency windows adapt to the trading span (quarter, month, week or day; at least three windows) | With calendar quarters, holding and size stability could be computed for only 7 of 53 wallets | Computable for 24 and 25 of 53 |
| Gradual-exit anchor 60% → 40% | The maximum observed share of gradual exits was 33%, so the component never rose above 56 | Spread p90 26 → 38 |
| Routed sells and look-alike tokens (see Methodology) | Sells were invisible for 13 of 16 wallets with closed positions; forged transfers from poisoning tokens | Realised PnL and win rate now available for those wallets |

Unchanged, and why:
- **Saturated components:** trades per active day, active-day ratio and recency sit at 100 for bots and very active wallets. That describes them correctly, so the anchors stay.
- **Early Entry:** computable for only 7 of 53 wallets, because most traded tokens have no DefiLlama price history and recent entries lack 30 days of forward data. Its thresholds are not calibrated yet. The score shows "not scored" rather than a guess.
- **Sample size:** a sample this small, dominated by two bot clusters, is not enough to move the other anchors. Re-run the report on larger and more varied samples, and on other networks, before changing them.

## Alert delivery

Watchlist alerts (`DnaAlert`) are always shown under **Alerts** in the app. A workspace can also add **notification channels** (`DnaChannel`) in the *Notification channels* panel on that page:

| Kind | Target | Server configuration | Format |
| --- | --- | --- | --- |
| Webhook | HTTPS URL | none | `POST` JSON `{id, type, demo, alert, wallet, network, link}`, signed |
| Telegram | chat id (or `@channel`) | `DNA_TELEGRAM_BOT_TOKEN` (one bot for the instance) | plain text, no `parse_mode` |
| Email | address, confirmed with a 6-digit code | `RESEND_API_KEY` + `DNA_EMAIL_FROM` | plain text |

Each channel has a minimum severity (`info`, `notable`, `high`), an optional list of alert kinds, and can be paused. The panel shows per-channel status (ready, delivering, failing, unverified, not configured on server), the last error and sent, pending and failed counts. **Send test** posts a sample message (`type: "dna.test"`, `[TEST]` prefix) immediately and outside the outbox; for an unverified email channel it sends a new verification code instead.

**Pipeline.** `checkWatch()` creates alerts and immediately calls `enqueueDeliveries()` for the workspace. The worker's `deliveries` loop (every 15 s) runs `processDeliveries()`: it enqueues anything missed, then sends what is due.

- **Outbox.** `DnaDelivery` has one row per (alert, channel), enforced by a unique key, so enqueueing is idempotent. Only alerts created after the channel (and within the last 24 hours) are enqueued, so adding a channel does not replay history. Email channels receive nothing until verified.
- **Claiming.** Due rows are leased with `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)` and a 2-minute `lockedUntil`, so concurrent workers never send the same row twice, and a crashed worker's rows become due again.
- **Retries.** A failure sets `nextAttemptAt` with exponential backoff (30 s, 2 min, 8 min, 32 min, about 2 h, capped at 6 h, plus up to 10% jitter). After `DNA_DELIVERY_MAX_ATTEMPTS` (6) attempts the row is `FAILED`. Permanent errors fail at once: 4xx responses other than 408 and 429, redirects, blocked targets, Telegram "chat not found", an unverified address, and delivery that is not configured on the server.
- **Receivers should deduplicate on `id`** (also sent as `X-DNA-Delivery`). Delivery is at-least-once: a worker that crashes after the receiver accepted a request but before recording `SENT` will retry it.
- **Never reported as sent when not configured.** Without Resend, development uses a log-only `EmailSender`: it writes the message to the server log and the delivery is recorded as `FAILED` ("Email delivery is not configured"). Production has no fallback sender. Without a Telegram token, Telegram deliveries fail with the same kind of message.

**Webhook signature.** Each webhook channel has a secret (`whsec_…`) generated on the server. It is shown once, when the channel is created or the secret is rotated. Every request carries `X-DNA-Signature: t=<unix seconds>,v1=<hex>`, where `v1 = HMAC-SHA256(secret, "<t>.<raw body>")`. Receivers should recompute it over the raw body, compare in constant time and reject timestamps older than about 5 minutes. `verifySignature()` in `packages/dna/src/server/webhook.ts` is a reference implementation. Requests also carry `X-DNA-Event: alert|test`.

**Plans.** Pro (`alertDelivery` feature) delivers every alert to up to 10 channels of any kind. Free allows 3 channels: its first webhook delivers every alert, while Telegram and email channels deliver **Demo network alerts only**, for evaluation, in line with the rule that the demo network unlocks every feature. Demo alerts are always marked: `demo: true` in webhook payloads, and a `[DEMO]` prefix plus a "synthetic data" network line in Telegram and email. After a downgrade, only the oldest webhook keeps delivering live alerts.

**API.** `GET/POST /api/channels`, `PATCH/DELETE /api/channels/[id]` (name, enabled, filters, target, `rotateSecret`), `POST /api/channels/[id]/test`, `POST /api/channels/[id]/verify` (email code). All go through `route()`: rate limit, same-origin writes and zod validation.

## Plans (freemium)

| | Free | Pro |
| --- | --- | --- |
| Live investigations per day | `DNA_FREE_DAILY_INVESTIGATIONS` (10) | unlimited |
| History depth (pages per stream) | `DNA_MAX_PAGES_FREE` (3) | `DNA_MAX_PAGES_PRO` (20) |
| Watchlist | 5 | 100 |
| Relationship graph, comparison, early-entry details, custom alert thresholds, all 8 behaviour dimensions, AI reports | Demo network only | yes |
| Alert delivery channels | 3: one webhook for all alerts; Telegram and email for demo alerts only | 10, any kind, all alerts |

The free investigation limit is consumed only when a new live analysis actually runs; cached profiles and the demo network do not count. Usage is counted atomically per workspace per day. A workspace is an anonymous httpOnly cookie, and only its SHA-256 hash is stored; it can optionally be linked to an email (see Accounts).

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

## Accounts (optional email sign-in)

A workspace starts anonymous: an httpOnly cookie `dna_ws`. Clearing cookies loses it, so Settings offers optional passwordless sign-in. Linking an email keeps the watchlist, alerts, recent searches and plan, and lets any device open them. There are no passwords, and wallet keys or signatures are never involved.

| Route | Behaviour |
| --- | --- |
| `POST /api/auth/request {email}` | Validates the email (zod, lowercased) and issues a single-use token that expires after `DNA_AUTH_TOKEN_TTL_MIN` (15) minutes. Requests are rate limited per IP (`DNA_AUTH_MAX_PER_IP`, Redis or memory) and per email (`DNA_AUTH_MAX_PER_EMAIL`, counted in the database). The link points to `/auth/verify?token=…`. The response gives `delivery` (`email` or `log`) and `sent`. It is the same whether or not the address already has an account. |
| `/auth/verify` page → `POST /api/auth/verify {token, merge}` | Consumes the token only when the user clicks **Sign in**, so mail scanners that prefetch links cannot use it up. |
| `GET /api/auth/verify?token=` | Direct variant: consumes the token, merges automatically and redirects (303) to `/settings?auth=<outcome>`. |
| `POST /api/auth/logout` | Revokes this browser's credential and issues a new anonymous workspace cookie. Other devices stay signed in. The route refuses (409) for an anonymous workspace, because signing out would lose it. |

**Verification outcomes.** If the email is new and the current workspace is anonymous, the email is *linked* to it. If the email already owns a workspace, the browser *switches* to that workspace. The anonymous workspace's watches (with their alerts), recent searches and missing settings are merged into it. Watches already present (same network and address) or over the plan's watchlist limit are skipped, and the anonymous workspace is then deleted. If the user unticks merge, the anonymous workspace is discarded instead. A workspace that already belongs to another email is never merged: signing in with a new email from it creates a separate workspace.

**Model.** `DnaAccount` stores a unique, lowercased email for one workspace, plus `verifiedAt`. `DnaSession` holds one hashed credential per signed-in device; the workspace's own `tokenHash` remains the anonymous credential. `DnaLoginToken` stores the hashed token, the email, `expiresAt` and `usedAt`. Every successful sign-in issues a new device session and revokes the cookie used before, which prevents session fixation.

**Email.** Email goes through `EmailSender` (`packages/dna/src/server/email.ts`). `ResendEmailSender` uses the Resend HTTP API and needs `RESEND_API_KEY`, `DNA_EMAIL_FROM` and `DNA_APP_URL`; emailed links are always built from `DNA_APP_URL`, never from the request `Host` header. Without a key, `LogEmailSender` writes the message, including the link, to the server log. The API then reports `sent: false`, and the UI says no email was sent and to check the server log. On a shared production instance, configure Resend or set `DNA_AUTH_ENABLED=false`, because anyone who can read the log can use the links. `DNA_EMAIL_DEV_EXPOSE=1` returns the link in the API response for the e2e suite only. `dnaConfig()` rejects it when `NODE_ENV=production`, and every API call then fails closed. The Playwright server runs the production build with `NODE_ENV=test` for this reason.

## Security

- The app never requests wallet connections, signatures, private keys or seed phrases. Input that looks like a private key or seed phrase is refused **in the browser before any request**, and refused again server-side.
- Provider and AI keys are server-side environment variables, validated with zod in `dnaConfig()`.
- Every route validates its input with zod (addresses, network slugs, filters, thresholds) and applies per-IP rate limits, which use Redis when available and memory otherwise. Buckets are keyed per route family, method and limit.
- Write routes reject cross-origin requests. Security headers include a strict CSP and `frame-ancestors 'none'`.
- **Webhook SSRF guard** (`server/ssrf.ts`). Only `http(s)` URLs without embedded credentials are accepted, and production requires `https`. Host names such as `localhost`, `*.internal` and `*.local`, as well as bare single-label names, are refused. Literal IPs, and every address a host name resolves to, are checked against 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.168/16, 192.0.0/24, the documentation and benchmarking ranges, multicast and reserved space, `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, and IPv4 addresses embedded in IPv6 (`::ffff:a.b.c.d`, NAT64). The check runs when a channel is saved and again **at connect time**, through a custom `lookup`, so the socket only connects to an address that passed the check and DNS rebinding cannot bypass it. Redirects are never followed, the whole request is limited to 10 s, and only 1 KB of the response is read. `DNA_WEBHOOK_ALLOW_LOOPBACK=true` allows 127/8 and `::1` only, for tests; the configuration is rejected if it is set with `NODE_ENV=production`, and the policy ignores it in production anyway.
- **Channel secrets.** Webhook secrets are stored server-side, because they are needed to sign requests, and are never returned by the list API. Telegram messages are sent as plain text, so alert content cannot inject markup or links, and the bot token is removed from error messages. An email address receives alerts only after its owner enters a 6-digit code (stored as a hash; it expires after 30 minutes, allows 5 attempts and can be resent once a minute). Channel writes are rate limited, and *Send test* allows 6 requests per minute.
- Email sign-in is optional and passwordless. Sign-in tokens, workspace cookies and device sessions are 32 random bytes, and only their SHA-256 is stored and looked up, so no raw secret is compared. A token is claimed by a single conditional update, which makes it single-use even under concurrent requests. Tokens expire after 15 minutes and are rate limited per IP and per email. Cookies are httpOnly, `SameSite=Lax` and `Secure` in production. All auth routes use the same `route()` wrapper (rate limit, same-origin check on writes, zod validation). The emailed link opens a confirmation page and keeps the token out of the address bar after reading it. Responses never claim an email was sent when it was not, and they do not reveal whether an address has an account.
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
| 7 | E2E (Playwright, demo network) | Done; 10 tests (including sign-in) |
| 8 | Docs, Docker, CI | Done |
| 9 | Alert delivery: webhook, Telegram and email channels, outbox, retries, SSRF guard | Done; 37 unit tests (signing, SSRF guard, transport) and 13 integration tests (local webhook server; Telegram and Resend mocked) |
| 10 | Optional email accounts (magic links, device sessions, workspace merge) | Done; 15 integration tests, 2 e2e tests |

## Tests

```bash
pnpm --filter @radar/dna test          # engine, sources (mocked HTTP), delivery, server and billing integration (needs PostgreSQL; Stripe, Telegram and Resend HTTP mocked)
pnpm --filter @radar/dna-web build && pnpm test:e2e:dna
# on another port: DNA_E2E_PORT=3101 pnpm test:e2e:dna
```

## Known limitations

- **Explorer access from servers:** Blockscout for Base, Arbitrum and Polygon answers server IPs with a Cloudflare challenge (HTTP 403). The analysis then fails with that explanation instead of returning partial data. Deployments need `ALCHEMY_API_KEY`, `GOLDRUSH_API_KEY`, `MORALIS_API_KEY` or `ETHERSCAN_API_KEY` for those networks. Optimism's Blockscout moved to `explorer.optimism.io`. Routed-sell lookups use Blockscout only, so on those networks the routed sends stay transfers out, and the coverage notes say so.

- **Live providers were not exercised end to end in development.** The Blockscout, Etherscan, Alchemy, DefiLlama, GoldRush and Moralis adapters were tested against mocked responses shaped like the providers' documented payloads, not against the live APIs (no keys were available). Verify them with real keys before relying on live results. The GeckoTerminal volume adapter passed one live smoke check (PEPE on Ethereum: top pool found, daily candles read, ratio computed).
- History depth is capped per plan. Very active wallets are analysed over their most recent window, and the profile is marked *partial history*.
- Aggregator and multi-hop swaps are reduced to net deltas. LP positions, lending, bridging, perps and NFTs are not modelled as trades.
- Token "age" is measured from DefiLlama's first recorded price, not the deployment block. Unlisted tokens have no age and no early-entry evaluation.
- Post-entry volume change uses the token's current top pool on GeckoTerminal only, and at most `DNA_VOLUME_MAX_TOKENS` tokens per analysis; other entries report it as unavailable. With `DNA_VOLUME_PROVIDER=none` it is unavailable everywhere.
- The Overview, Scanner and Explorer cover wallets profiled on this instance, not whole chains.
- Inferred relationships depend on the neighbours expanded (`DNA_NEIGHBORS`), and the funding source is the earliest inbound native transfer *within the fetched window*.
- Alert delivery runs only in the DNA worker. With `DNA_JOB_MODE=inline` and no worker, alerts are enqueued but not sent.
- Telegram and Resend were tested with mocked HTTP only. Telegram linking is manual: the user enters a chat id, and there is no bot `/start` handshake.
- Inline job mode suits a single web instance; use queue mode with the worker for multiple instances.
