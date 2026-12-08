# Wallet DNA

**On-chain behavioral intelligence.** Wallet DNA answers one question: *what does this wallet's behaviour tell us about how it trades?* It rebuilds trades, positions and PnL from public transaction history. It then scores timing, discipline and consistency, assigns rule-based labels and maps relationships. Every conclusion links back to the transactions that support it.

It describes past behaviour in the analysed window. It does not predict what a wallet will do, and scores are never presented as guarantees.

- Web app: `apps/dna` (Next.js, port 3001)
- Engine and server pipeline: `packages/dna`
- Worker: `apps/worker/src/dna-main.ts` (BullMQ consumer, watch checks, stale-job cleanup; health on port 8788)
- Database: the `Dna*` models in `packages/db/prisma/schema.prisma` (migrations `wallet_dna`, `dna_accounts`)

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

For live data, the explorer providers configured in `@radar/core` work without keys on Blockscout networks. You can also set `ALCHEMY_API_KEY` and/or `ETHERSCAN_API_KEY`. DefiLlama prices need no key.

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
                │          HistorySource (explorer | alchemy | demo)     PriceSource (DefiLlama, cached | demo)
                │                                              │
                └─ GET profile / trades / graph / compare / scanner ◄── DnaProfile (JSON + denormalised score columns)
```

**Separation of raw and derived data.** `DnaRawHistory` caches normalised provider output: transactions, token transfers, internal transfers and coverage. Its TTL is `DNA_RAW_TTL_MIN`, and it records the number of pages requested, so a deeper plan refetches. `DnaProfile` stores the derived profile with denormalised score and metric columns for ranking. `DnaSnapshot` keeps a history of profiles. `DnaPriceCache` caches hourly historical prices; misses are retried after 24 hours.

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
| **DefiLlama coins API** | Implemented, default prices | Free; historical prices (`batchHistorical`, ±6h search window), current prices, first recorded price | Listed tokens only, so long-tail tokens are often unpriced; no volume data, so post-entry volume change is reported unavailable |
| **GoldRush (Covalent)** | Evaluated, not implemented | Broad chain coverage, decoded logs, historical balances and prices | Credit-based pricing; would plug in as another `HistorySource` |
| **Moralis** | Evaluated, not implemented | Wallet history with decoded swaps; wallet PnL endpoints | Its PnL is computed by the vendor with an undisclosed method. Wallet DNA computes PnL itself so every number is explainable; Moralis would be useful as a swap-decoding source |
| **DEX data** (subgraphs, GeckoTerminal) | Not used | Pool-level swaps and volume | Swaps are detected from the wallet's own transfers, which works across DEXes and aggregators; DEX volume would enable the post-entry volume metric |

Adding a provider means implementing `HistorySource` (`supports`, `fetch`, `neighbor`) or `PriceSource` (`historical`, `current`, optionally `firstRecorded`, `volumeChange`). `historySourceFor()` and `priceSourceFor()` choose a provider per network.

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

The free investigation limit is consumed only when a new live analysis actually runs; cached profiles and the demo network do not count. Usage is counted atomically per workspace per day. A workspace is an anonymous httpOnly cookie, and only its SHA-256 hash is stored; it can optionally be linked to an email (see Accounts).

**Billing.** No payment provider is bundled and no fake checkout is shown. `DnaSubscription` drives the plan: only `active` or `trialing` Pro subscriptions within their period grant Pro. Otherwise the workspace's own plan applies, which defaults to `DNA_DEFAULT_PLAN`; set it to `PRO` for a private instance. The `BillingProvider` interface (`plans.ts`) is the integration point, and `billingProvider()` returns `null` until one is wired in. An operator can grant Pro by inserting an active subscription row.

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
- Email sign-in is optional and passwordless. Sign-in tokens, workspace cookies and device sessions are 32 random bytes, and only their SHA-256 is stored and looked up, so no raw secret is compared. A token is claimed by a single conditional update, which makes it single-use even under concurrent requests. Tokens expire after 15 minutes and are rate limited per IP and per email. Cookies are httpOnly, `SameSite=Lax` and `Secure` in production. All auth routes use the same `route()` wrapper (rate limit, same-origin check on writes, zod validation). The emailed link opens a confirmation page and keeps the token out of the address bar after reading it. Responses never claim an email was sent when it was not, and they do not reveal whether an address has an account.
- Provider output is normalised (lowercased addresses, decimal strings, bounded token metadata) before use, and React escapes all rendered text. Provider failures map to typed errors and graceful degradation, never to fabricated values.

## Phases and status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture, schema, design system | Done |
| 2 | Provider layer (explorer, Alchemy, DefiLlama, demo), caching, retries, pagination | Done; live providers tested with mocked HTTP only (see Limitations) |
| 3 | Engine: classification, ledger, metrics, scores, behaviour, labels, early entry | Done; 16 engine tests |
| 4 | Pipeline, jobs, plans, watchlist alerts, AI layer | Done; 9 integration tests against PostgreSQL |
| 5 | API routes | Done |
| 6 | UI: all ten sections plus Methodology | Done |
| 7 | E2E (Playwright, demo network) | Done; 10 tests (including sign-in) |
| 8 | Docs, Docker, CI | Done |
| 9 | Optional email accounts (magic links, device sessions, workspace merge) | Done; 15 integration tests, 2 e2e tests |

## Tests

```bash
pnpm --filter @radar/dna test          # engine, sources (mocked HTTP), server integration (needs PostgreSQL)
pnpm --filter @radar/dna-web build && pnpm test:e2e:dna
# on another port: DNA_E2E_PORT=3101 pnpm test:e2e:dna
```

## Known limitations

- **Live providers were not exercised end to end in development.** The build environment had no outbound network access, so the Blockscout, Etherscan, Alchemy and DefiLlama adapters were tested against recorded or mocked responses. Verify them with real keys before relying on live results.
- History depth is capped per plan. Very active wallets are analysed over their most recent window, and the profile is marked *partial history*.
- Aggregator and multi-hop swaps are reduced to net deltas. LP positions, lending, bridging, perps and NFTs are not modelled as trades.
- Token "age" is measured from DefiLlama's first recorded price, not the deployment block. Unlisted tokens have no age and no early-entry evaluation.
- Post-entry volume change is unavailable because no configured source provides volume.
- The Overview, Scanner and Explorer cover wallets profiled on this instance, not whole chains.
- Inferred relationships depend on the neighbours expanded (`DNA_NEIGHBORS`), and the funding source is the earliest inbound native transfer *within the fetched window*.
- Inline job mode suits a single web instance; use queue mode with the worker for multiple instances.
