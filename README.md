# RADAR

**See what's moving onchain.** Multichain DeFi intelligence and monitoring for EVM networks, with Robinhood Chain as the priority network.

RADAR investigates tokens, wallets, liquidity, contracts and deployers. It reads chain state directly over JSON-RPC, enriches with explorer APIs, and runs a dedicated indexer for DEX events, watched wallets and alerts. Values that cannot be measured are shown as unavailable, with the reason. RADAR does not estimate or fill them in.

| Doc | Contents |
| --- | --- |
| [PROJECT.md](PROJECT.md) | Architecture and data flow |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Feature checklist, verification status, blocked dependencies |
| [NETWORKS.md](NETWORKS.md) | Chain registry, Robinhood Chain research, adding chains |
| [API.md](API.md) | HTTP API reference |
| [TESTING.md](TESTING.md) | Test suites, how to run them, latest results |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Local setup, Docker, Vercel, worker hosting, production checklist |
| [.env.example](.env.example) | Every environment variable |

## Quick start

```bash
pnpm install
cp .env.example .env            # then edit; copy to apps/web/.env.local and packages/db/.env as well
docker compose up -d postgres redis
pnpm db:migrate
pnpm dev                        # web on http://localhost:3000
pnpm dev:worker                 # indexer + alert worker (separate terminal)
```

## Layout

```
apps/web         Next.js App Router frontend + API routes (Vercel)
apps/worker      Long-running indexer, alert evaluator, webhook delivery (persistent host)
packages/chains  EVM chain registry and env overrides
packages/core    RPC clients, ERC-20, DEX pricing, decoding, risk analysis, explorer adapters
packages/db      Prisma schema, migrations, idempotent ingestion helpers
```

## The beast

`/beast` is a separate experience: a creature that takes one step per Bitcoin block, with its mood and armour derived from fees and block timing (`apps/web/src/lib/beast/life.ts`). It is not linked from the RADAR navigation. Guesses, streaks and footprints are shared and scored on the server (`apps/web/src/lib/server/beast.ts`), so it needs `DATABASE_URL` with migrations applied; no worker is required.

To deploy it as its own site, set `BEAST_SITE=1` and, at build time, `NEXT_PUBLIC_BEAST_NAME` and `APP_URL`.
