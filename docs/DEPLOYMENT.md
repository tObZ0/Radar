# Deployment

Rune Intelligence is two processes that share one PostgreSQL database:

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
