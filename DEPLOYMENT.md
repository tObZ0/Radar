# Deployment

RADAR runs as three parts: a **web app** (Next.js on Vercel), a **worker** (persistent Node process), and **data stores** (PostgreSQL and Redis). The worker must not run on serverless functions: it holds indexing loops, checkpoints and a BullMQ consumer.

> Nothing has been deployed. Deploying to paid infrastructure needs the owner's approval.

## 1. Local development

Requirements: Node 22, pnpm 10, and Docker (or local PostgreSQL 16 and Redis 7).

```bash
pnpm install
cp .env.example .env
cp .env apps/web/.env.local          # Next.js reads env from its own directory
cp .env packages/db/.env             # Prisma CLI reads env here
docker compose up -d postgres redis
pnpm db:migrate                      # prisma migrate deploy
pnpm dev                             # http://localhost:3000
pnpm dev:worker                      # worker; health on http://localhost:8787/health
```

To run the whole stack in containers: `docker compose up --build` (services `postgres`, `redis`, `migrate`, `worker`, `web`).

## 2. Database: Neon PostgreSQL

1. Create a Neon project. Copy the pooled connection string, append `?sslmode=require`, and use it as `DATABASE_URL` for the web app.
2. Prisma migrations need a direct (non-pooled) connection. Run them from CI or a workstation: `DATABASE_URL=<direct url> pnpm db:migrate`.
3. Migrations live in `packages/db/prisma/migrations`. Never edit an applied migration; create a new one with `pnpm db:migrate:dev --name <change>`.

## 3. Redis

Any managed Redis works (Upstash, Redis Cloud, ElastiCache). The worker requires it for the BullMQ webhook queue. The web app uses it, when `REDIS_URL` is set, for rate limits shared across serverless instances; without it, each instance rate-limits in memory.

## 4. Web app on Vercel

1. Import the repo and set **Root Directory** to `apps/web`. `apps/web/vercel.json` installs and builds from the monorepo root, and `prisma generate` runs before `next build`.
2. Environment variables:
   - Required: `DATABASE_URL`, `APP_URL` (the exact production origin, e.g. `https://radar.example`; SIWE domain checks depend on it).
   - Recommended: `REDIS_URL`, `ETHERSCAN_API_KEY`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`.
   - Optional: `RPC_URL_*` and other overrides from `.env.example`.
3. Long API routes (token, wallet, contract and deployer reports) set `maxDuration = 60`. Lower values are fine on plans with shorter limits; these routes cache results for 30–120 s.
4. Never put RPC keys in `NEXT_PUBLIC_*` variables. Wallet connections use public RPCs. RADAR's own data calls always run server-side.

## 5. Worker on persistent hosting

Any always-on container host works: Fly.io, Railway, Render background worker, ECS/Fargate, a VM, etc.

```bash
docker build -f Dockerfile.worker -t radar-worker .
docker run -d --restart unless-stopped --env-file .env -p 8787:8787 radar-worker
```

- Required env: `DATABASE_URL`, `REDIS_URL`, `WORKER_CHAINS`. Strongly recommended: dedicated `RPC_URL_<SLUG>` endpoints, because public RPCs limit `eth_getLogs`.
- Health: `GET :8787/health` returns 503 when any chain has not completed a tick within 5 minutes. Point the host's health check at it.
- Scaling: run **one worker per set of chains**. Two workers indexing the same chain are safe, because inserts are idempotent, but they waste RPC quota.
- First start indexes from `head - INITIAL_LOOKBACK_BLOCKS`. Restarts resume from the stored checkpoint.
- Backfill: stop the worker, lower `IndexerCheckpoint.lastBlock` for the chain (`stream = 'main'`), and restart. Duplicate events are skipped.

## 6. Production readiness checklist

- [ ] Robinhood Chain values confirmed against official docs (see NETWORKS.md); `/api/health` shows chain-id matches.
- [ ] Robinhood DEX / WETH / Multicall3 addresses verified and configured, or deliberately left disabled.
- [ ] Dedicated RPC endpoints configured for every chain in `WORKER_CHAINS`.
- [ ] `ETHERSCAN_API_KEY` set, and its plan covers the chains you rely on (some chains need a paid Etherscan tier).
- [ ] `APP_URL` equals the production origin; HTTPS enforced.
- [ ] Neon backups / PITR enabled; migrations applied with `pnpm db:migrate`.
- [ ] Worker deployed with restart policy and health check; alerts on 503.
- [ ] Log drain configured for web (Vercel) and worker (stdout JSON via pino).
- [ ] Error reporting: wire Sentry or similar into `apps/web/src/lib/server/log.ts` and the worker `loop()` error path (not bundled; no DSN available).
- [ ] `pnpm audit --prod` clean; CI green, including `LIVE_RPC=1` E2E.
- [ ] Live verification run against public mainnet data (see TESTING.md, "Not yet verified").
- [ ] `NEXT_PUBLIC_RADAR_TOKEN_ADDRESS` left empty until an official $RADAR token exists.
