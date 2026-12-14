# Runelens

**Read the runes before they move.** Live at [runelens.fun](https://runelens.fun).

Onchain intelligence for Bitcoin Runes. Runelens indexes Runes directly from Bitcoin blocks and turns them into research tools: rune analytics, wallet behaviour classification, smart-money tracking, an etching monitor, flow graphs, alerts, watchlists and an AI analyst that answers only from indexed data.

Every figure on the platform comes from the indexer or a named provider. If a source is down or a metric cannot be measured, the page says so and shows nothing in its place. The platform never estimates, back-fills or invents values, and it never asks for private keys or seed phrases.

| Doc | Contents |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, data flow, indexer design, database |
| [docs/DATA.md](docs/DATA.md) | Data sources, providers, methodology, known limitations |
| [docs/API.md](docs/API.md) | HTTP API reference |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Local setup, Docker, Vercel and worker hosting, production checklist |
| [.env.example](.env.example) | Every environment variable |

## Site and identity

| Page | Path | What it is |
| --- | --- | --- |
| Landing | `/` | Hero with the live **Block Ring**, live 24h figures from the index, the instruments, how the index works, a ticker of fresh etchings |
| Features tour | `/features` | One section per instrument, each beside a live panel built from real index data |
| Dashboard | `/dashboard` | The product, with the sidebar app shell |

**Brand:**
- **Mark:** an open ring (the lens) with a glint and the rune ᚱ (Raidho, "journey").
- **Instrument glyphs:** each instrument carries an Elder Futhark rune chosen for its meaning: ᚠ wealth for the Explorer, ᛗ people for Wallets, ᛊ victory for Smart Money, ᚲ torch for Etchings, ᚱ journey for Flow, ᚨ wisdom for the Analyst, ᛉ protection for Alerts and ᛟ heritage for Watchlists.
- **Drawing:** glyphs are drawn as SVG strokes (`components/brand.tsx`), so they render without a runic font.

**The Block Ring** (`components/block-ring.tsx`):
- **Layout:** the latest 36 indexed blocks are arranged around a dial, newest at 12 o'clock.
- **Bars:** each bar's length is the block's rune transactions, split into mint transactions and transfers. A dot marks blocks with etchings.
- **Live behaviour:** the ring turns one step when a new block is indexed.
- **Reading a block:** hover, or move keyboard focus onto a bar, and the centre shows that block's details.
- **Table view:** the dashboard pairs the ring with a table of the same numbers.

## Features

| Area | What it does |
| --- | --- |
| **Dashboard** | A configurable dashboard (saved per user) with the Block Ring, index status, onchain activity, trending runes, largest transfers, new etchings, smart-money flows and live updates. |
| **Rune Explorer** | Filters and sorts (recently etched, holders, volume, supply, active, trending, recently distributed). Rune pages show supply, mint terms, holders, concentration (top-10, HHI, Gini), activity charts, flows, transfers and market data when available. |
| **Wallet Intelligence** | Balances, activity and labels: Whale, Early Buyer, Accumulator, Distributor, Active Trader, Long-term Holder, New Market Participant. Each label shows its rule, its score and the transactions that satisfy it. A label the index cannot evaluate is shown as not evaluable, with the reason. |
| **Smart Money** | Wallets ranked by labels and net flows, plus large transfers in runes with a real holder base. |
| **Etching Monitor** | New etchings, streamed live, with terms, premine share and mint progress. |
| **Rune Flow** | An interactive force graph of rune movements between wallets. Click a node to inspect it. Addresses are never given identities. |
| **AI Rune Analyst** | Claude with 18 read-only tools over the index. It must cite tool results for every fact, metric, transaction and wallet, and it keeps facts apart from interpretation. Anything not grounded in a tool result is removed before the answer is shown. |
| **Alerts** | Rules for wallet activity, whale transfers, new etchings, concentration changes, volume spikes and distributing wallets. Rules are evaluated on each new block. Delivery is in-app, to a signed webhook, or to Telegram, with retry and backoff. |
| **Watchlists & notes** | Runes, wallets and transactions with live figures, plus research notes. |
| **Data status** | Index coverage, lag, worker heartbeat and provider health. |

## Quick start

Requirements: Node 22, pnpm 10, PostgreSQL 16 and Redis 7. Docker can provide Postgres and Redis.

```bash
pnpm install
cp .env.example .env                    # defaults index the last 144 blocks from mempool.space
docker compose up -d postgres redis     # or point DATABASE_URL / REDIS_URL at your own
pnpm db:generate && pnpm db:migrate
pnpm dev:worker                         # terminal 1: indexer, alerts, market data
pnpm dev                                # terminal 2: http://localhost:3000
```

The first run indexes the configured window, which takes a few minutes on the public Esplora API. Pages show their empty or unavailable states until real blocks are indexed.

To run everything in containers instead: `docker compose up --build`.

## Repository layout

```
apps/
  web/        Next.js 15 app: pages, API routes, auth, SSE live updates
  worker/     Long-running indexer: blocks → runes, alerts, deliveries, market sync
packages/
  protocol/   Runes protocol (runestone decoding, cenotaphs, names, balance engine)
  db/         Prisma schema and migrations (PostgreSQL)
  providers/  Block sources (Bitcoin Core RPC, Esplora), market data, ord client
  intel/      Queries, wallet classification, statistics, alerts, AI analyst
```

## Tests

```bash
pnpm typecheck
pnpm test                               # unit tests and worker integration tests
pnpm test:e2e -- --trace off            # Playwright against a running server with indexed data
```

- **Worker integration tests** index real mainnet block 840000 (the Runes activation block) from Esplora. They check DOG supply and holder sums, page through all 1,196 UNCOMMON•GOODS mints in that block, and check wallet labels and flow-graph invariants.
- **Safety:** these tests refuse to run unless `DATABASE_URL` names a `*_test` database.
- **Protocol tests** use fixtures taken from mainnet transactions.

## Security

- **Accounts:** email and password only. Passwords are hashed with scrypt.
- **Sessions:** tokens are stored only as hashes, in HttpOnly SameSite cookies. Repeated failed logins are locked out per account and per IP.
- **Writes:** every write must pass a same-origin check, input validation (zod) and a Redis-backed rate limit.
- **Browser hardening:** CSP and security headers are set on every response.
- **Secrets:** all API keys stay server-side.
- **Webhooks:** destinations are checked against private and reserved address ranges (SSRF protection), and deliveries are HMAC-signed.
- **Wallets:** wallet analysis needs only public addresses. The platform never requests or stores private keys or seed phrases.
