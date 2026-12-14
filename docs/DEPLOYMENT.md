# Deployment

Runelens is two processes that share one PostgreSQL database:

- **web**: Next.js. Stateless and horizontally scalable. Can run on Vercel.
- **worker**: the indexer and alert engine. A single long-running instance. It must **not** run on serverless and must not run as more than one replica.

Redis is optional but recommended once there is more than one web instance. It makes rate limits and caches shared.

## Local

See the quick start in the README. Useful commands:

```bash
pnpm --filter @rune/worker index:once 10   # index up to 10 blocks and exit
pnpm db:migrate:dev                        # create a migration after editing schema.prisma
```

## Docker (self-hosted)

```bash
cp .env.example .env   # set APP_URL to the public origin, plus any provider keys
docker compose up --build -d
```

Compose runs `postgres`, `redis`, a one-shot `migrate`, `worker` (with a healthcheck on `:8787/health`) and `web` (on `:3000`). Postgres and Redis bind to localhost only. Put a TLS-terminating reverse proxy in front of `web`.

## Vercel (web) + a container host (worker)

1. **Database:** create a managed Postgres (Neon, Supabase, RDS...) and run `pnpm db:migrate` against it once per release.
2. **Web on Vercel:**
   - Import the repo with the root directory `apps/web`. `apps/web/vercel.json` sets the monorepo install and build commands.
   - Set `DATABASE_URL` (pooled), `APP_URL` (the production origin), `REDIS_URL` (e.g. Upstash, recommended), `ANTHROPIC_API_KEY`, `BITCOIN_NETWORK` and `ALLOW_SIGNUP`.
3. **Worker:** run `Dockerfile.worker` on any always-on container host (Fly.io, Railway, ECS, a VM). Set the same `DATABASE_URL` plus:
   - the block source (`BITCOIN_RPC_*` or `ESPLORA_URL`)
   - `INDEX_MODE`
   - market and alert variables
4. **Verify:** open `/status` and confirm the worker heartbeat is fresh and the lag is near 0.

## Vercel only (no worker host): the embedded indexer

Set `EMBEDDED_INDEXER=true` (and `CRON_SECRET`) on the Vercel project and skip the worker entirely. The web app then runs the same indexer, alerts, delivery and periodic jobs in bursts of at most 50 seconds. Two things start a burst:
- **Vercel Cron:** `/api/cron/index`, scheduled daily in `vercel.json`, which is the Hobby limit. On Pro, change the schedule to `* * * * *`.
- **Site traffic:** after the response is sent, any request to `/api/status`, `/api/overview` or `/api/blocks` starts a burst if the last one is more than 45 seconds old.

A lease row guarantees that only one burst runs at a time. Bursts also stand down whenever a dedicated worker is heartbeating, so adding a worker later needs no change.

Trade-off: with no visitors and no frequent cron, the index and alerts pause, then catch up on the next burst. `/status` shows the real lag, so a pause is visible. For continuous alerting, run the worker (below) or use a per-minute cron.

Migrations run during the Vercel build (`vercel.json`), over `DATABASE_URL_UNPOOLED` when it is set (Neon adds it).

## Reference setup: Vercel (web) + Fly.io (worker) + Neon (Postgres)

This is the setup the repo is configured for (`apps/web/vercel.json`, `fly.toml`, `.github/workflows/deploy-worker.yml`).

1. **Database (Neon via Vercel).** In the Vercel dashboard open the `runelens` project, then Storage, then Create Database, then Neon, region `iad1`, and connect it to the project. Vercel adds `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) to the project.
   - The web app uses the pooled `DATABASE_URL`.
   - The worker and migrations use the **direct** URL. The worker holds long transactions while indexing, which a transaction pooler would break.
   - Cost note: the worker touches the database every few seconds, so Neon's compute never scales to zero. At the minimum size (0.25 CU) that is about 180 CU-hours a month. The free plan's 100 CU-hours run out partway through the month, so plan on Neon Launch (about $20/month at that size) for continuous operation.
2. **Worker (Fly.io).**
   ```bash
   fly auth login
   fly apps create runelens-worker          # or another name; update `app` in fly.toml
   fly secrets set -a runelens-worker \
     DATABASE_URL="<Neon DATABASE_URL_UNPOOLED>" \
     WEBHOOK_SIGNING_SECRET="$(openssl rand -hex 32)" \
     MAGICEDEN_API_KEY="<optional>"
   fly deploy --remote-only --ha=false     # runs migrations, then starts one machine
   fly logs                                 # watch it catch up to the tip
   ```
   For deploys from GitHub, add `FLY_API_TOKEN` (`fly tokens create deploy -a runelens-worker`) as a repository secret. `.github/workflows/deploy-worker.yml` then deploys on every push to `main` that touches the worker, and on demand.
3. **Web (Vercel).** The project builds `apps/web` with the monorepo commands from `vercel.json`. Set `APP_URL` to the production origin. Writes from any other origin are refused. Optionally also set `ANTHROPIC_API_KEY` and `REDIS_URL`.
   - Vercel Authentication is on for `*.vercel.app` URLs by default. Turn it off, or add a custom domain, when the site should be public. Until then, link previews and visitors without a Vercel login can't load it.
4. **Verify.** Open `/status`. The worker heartbeat should be under three minutes old and the lag near 0 once the window has been indexed (about 5 minutes for 144 blocks).

### Choosing an index mode
- `window`: fast to start; good for monitoring recent activity. Older runes are marked partial coverage.
- `full`: exact data for every rune. Run Bitcoin Core with `txindex=1` next to the worker and set `BITCOIN_RPC_URL`. Indexing from 840000 over a public Esplora API is slow and rate-limited.

## Production checklist

- [ ] `APP_URL` matches the public origin exactly. Writes from any other origin are refused.
- [ ] HTTPS everywhere. Session cookies are `Secure` in production.
- [ ] `WEBHOOK_SIGNING_SECRET` is set to a long random value.
- [ ] Secrets live in the platform's secret store, never in images or in the repo.
- [ ] Exactly one worker replica, with restart-on-failure and the healthcheck wired to alerting.
- [ ] Postgres backups are enabled. The index can be rebuilt from the chain, but user data cannot.
- [ ] `ALLOW_SIGNUP=false` if the deployment is private.
- [ ] Logs (JSON via pino) are shipped to your log platform. Monitor `/api/status` and the worker `/health`.
- [ ] A market API key is configured if market data is needed. Otherwise set `MARKET_PROVIDER=none` and the UI states that prices are not configured.
