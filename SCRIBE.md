# SCRIBE

**Bitcoin writes. Scribe observes.**

Scribe is an autonomous Bitcoin intelligence agent. It follows the chain block by block, decodes rune
and inscription activity itself, notices what is unusual, writes short evidence-backed observations,
answers questions about current activity, and operates a policy-controlled treasury. It is a witness,
not a trading bot: it does not predict prices or give financial advice.

Scribe lives in this monorepo next to RADAR and shares nothing with it except the toolchain.

| Workspace | Role |
| --- | --- |
| `packages/scribe-core` | Bitcoin parsing (blocks, transactions, scripts, addresses), Runestone and inscription-envelope decoding, significance detectors, observation composer, data-provider adapters, treasury policy engine, X client, Claude client and read-only tool set |
| `packages/scribe-db` | Prisma schema and migrations, idempotent ingestion, reorg rollback, Postgres job queue, audit log |
| `apps/scribe-worker` | Background agent: block follower, analyst, network sampler, publisher, treasury sync, job runner |
| `apps/scribe-signer` | Separate treasury execution service. The only process that holds a private key |
| `apps/scribe-web` | Next.js app: the eight pages and the HTTP API |

---

## 1. Data integrity rules

These rules are enforced in code, not just documented.

* **Live or unavailable, never invented.** Every metric is a `Measured<T>`: either `live` with its
  source, or `unavailable` with a reason. The UI renders the reason. There is **no demo dataset** and
  no demo mode, so demo values can never mix with chain records.
* **Scribe reads the chain itself.** Raw blocks are fetched, checked against their merkle root and
  parsed locally. Runestones (etchings, mints, edicts, cenotaphs) and inscription envelopes are
  decoded from the transactions themselves. Third-party indexers are optional enrichment for values a
  block cannot give (total supply, holder counts, inscription numbers, address balances). Without an
  indexer these are shown as unavailable.
* **Evidence travels with every claim.** Each observation stores its evidence (txid, block height,
  rune id, inscription id, source). Generated text is checked against that evidence before it is stored
  (`verifyGrounding`): any number or identifier in the text that is not in the evidence rejects it.
* **Silence is allowed.** Detected events below the observation threshold are stored as routine and not
  surfaced. When nothing passes the threshold, nothing is published.
* **No revenue is assumed.** Revenue sources can be recorded, but each stays `NOT_INTEGRATED` until a
  real integration exists. None exists today.

## 2. Architecture

```
                 ┌──────────────── mempool.space / Esplora ──────────────┐
                 │   Bitcoin Core RPC (optional, becomes primary)         │
                 │   ord / UniSat / Hiro (optional enrichment)            │
                 └───────────────┬───────────────────────────────────────┘
                                 │ raw blocks, txs, fees, mempool
┌────────────── scribe-worker ───▼─────────────────────────┐
│ follower   tip → fetch raw block → merkle check → parse  │
│            → runestones/envelopes → ingest (idempotent)  │
│            → detectors → DetectedEvent (dedupe key)      │
│ analyst    events ≥ threshold → Observation (+evidence)  │
│            → Post draft (PENDING_REVIEW)                 │
│ publisher  APPROVED posts → X (only if verified + on)    │
│ network    fee / mempool / difficulty / hashrate snaps   │
│ treasury   balances + history of registered wallets      │
│ jobs       Postgres queue: SKIP LOCKED, dedupe, backoff  │
└───────────────┬──────────────────────────────────────────┘
                │ PostgreSQL (all state, audit log, queue)
┌───────────────▼─── scribe-web (Next.js) ─────────────────┐
│ pages + /api/*   public reads · operator writes          │
│ chat → Claude with read-only tools (or data-only answer) │
│ treasury proposals → policy check → approvals            │
└───────────────┬──────────────────────────────────────────┘
                │ HMAC-signed request: proposal id only
┌───────────────▼─── scribe-signer (separate process) ─────┐
│ holds the WIF key · reloads proposal + policy from DB    │
│ re-checks policy against a fresh balance · builds/signs  │
│ dry-run unless SIGNER_BROADCAST=true                     │
└──────────────────────────────────────────────────────────┘
```

**Agent loop.** Each loop has its own interval (configurable on the Agent page), its own error
recovery, and writes structured JSON logs to stdout plus `AgentLog` rows. Reorgs are handled by
comparing stored hashes over the last `SCRIBE_REORG_DEPTH` blocks and rolling back from the fork
point. Pausing the agent stops analysis and publishing; following and sampling continue, so the record
keeps no gaps.

**Detectors** (thresholds editable on the Agent page): large transfers, rune etchings, mint surges,
notable burns and cenotaphs, fee spikes, inscription bursts by content type. Each event has a subject
key, so the same thing is never reported twice. Mint-surge keys repeat once per window on purpose.

**Writing.** Observations are composed deterministically from evidence. When an Anthropic key is set
and "Use AI writer" is on, Claude rewrites the text with a structured-output schema, and the result must
pass the grounding check or the deterministic text is kept.

## 3. Security model

* **The AI never touches keys or money.** Claude gets read-only tools only: chain lookups, the
  database, search. No tool can create, approve or execute a treasury action.
* **Key isolation.** Only `scribe-signer` reads `SIGNER_WIF`, and it removes the variable from
  `process.env` after loading. The web app and worker hold only `SIGNER_SHARED_SECRET`.
* **Signer requests are authenticated and minimal.** HMAC-SHA256 over the timestamp and the body,
  compared in constant time, with a 60-second window. The body carries only a proposal id and the
  acting operator's name. The signer reloads the
  proposal, the policy and the wallet from the database, fetches a fresh balance, re-runs the policy
  engine, atomically claims `APPROVED → EXECUTING`, and refuses on any violation.
* **Policy engine** (`scribe-core/src/treasury/policy.ts`), applied at proposal, approval and
  execution:
  * per-transaction, daily and monthly limits (spent amounts include fees)
  * minimum reserve
  * destination allowlist
  * fee-rate cap
  * operator approval above a threshold
  * global emergency pause
  * refusal of action types with no execution integration

  An unknown balance counts as a violation, not as a pass.
* **Dry run by default.** `SIGNER_BROADCAST=false` builds, signs and validates the transaction and
  returns it without broadcasting. Every proposal can also be simulated first.
* **Operators** are created from the server shell only (`pnpm scribe:admin <name>`), so a new
  deployment cannot be claimed from the browser. Passwords are hashed with scrypt; unknown usernames
  take the same time as wrong passwords. Sessions are HTTP-only, SameSite=Strict cookies that expire.
* **Write protection.** Every mutating API route requires an operator session, refuses cross-origin
  requests, validates bodies with Zod and is rate limited (Redis when `REDIS_URL` is set). Login is
  limited to 8 attempts per 5 minutes.
* **Audit log.** Every operator action, signer call, pause and policy change writes an `AuditLog` row.
  Treasury records and proposals are public (read-only) on the Treasury page.
* **Publishing safety.** Auto-publish is off by default and cannot be switched on until the X
  credentials pass verification. Posts are checked for length and near-duplicates (normalised hash),
  and limited by a minimum interval and a daily maximum.
* **Inscription content** is served only for raster images, with `Content-Security-Policy: sandbox`
  and `nosniff`. Scribe never renders inscribed HTML, SVG or scripts.

## 4. Running locally

Requirements: Node 20+, pnpm 9, PostgreSQL 14+. Redis is optional.

```bash
pnpm install
cp .env.scribe.example .env.scribe          # edit: at minimum SCRIBE_DATABASE_URL
set -a; . ./.env.scribe; set +a              # do this in every terminal below

# database
createuser scribe -P && createdb -O scribe scribe   # or: docker compose up -d postgres
pnpm scribe:db:generate
pnpm scribe:db:migrate

# an operator account (prompts for a password, min 12 chars)
pnpm scribe:admin operator

# processes (one terminal each)
pnpm scribe:worker        # follows mainnet from the tip minus SCRIBE_INITIAL_BACKFILL_BLOCKS
pnpm scribe:dev           # web on http://localhost:3100
pnpm scribe:signer        # optional: only if SIGNER_WIF is set
```

`pnpm scribe:worker:once` runs a single follow + analyse pass and exits, which is useful for checking
a configuration. The worker exposes `GET :8788/health`.

**Production:** `pnpm scribe:build && pnpm scribe:start` for the web app. Run the worker and the
signer as long-lived services (systemd, a container, or similar). Run the signer on a host or
container that is not reachable from the internet, and set `SIGNER_URL` to its private address.

**Onboarding.** Settings → Integrations shows each integration, whether it is configured, the
variables it needs, and a **Test** button that makes a real request: chain tip, indexer lookup,
model call, X `verify_credentials`, or signer health.

## 5. Testing

| Suite | Command | Covers |
| --- | --- | --- |
| Core | `pnpm --filter @scribe/core test` | Varint/tx/block parsing, merkle root, addresses, Runestone decoding (real mainnet fixtures: DOG etching and transfer, UNCOMMON•GOODS), rune names, inscription envelopes, policy engine, HMAC, OAuth 1.0a signature (Twitter's published test vector), grounding check, post fitting, detectors, chat planner |
| Core, full block | `BLOCK_840000_FILE=… pnpm --filter @scribe/core test` | Decodes all of block 840000 (the runes activation block) |
| DB | `SCRIBE_TEST_DATABASE_URL=… pnpm --filter @scribe/db test` | Idempotent ingest, reorg rollback, job queue (dedupe, single claim under races, backoff, failure) |
| Signer | `pnpm --filter @scribe/signer test` | Building and signing p2tr and p2wpkh transfers with change, skipping postage-sized UTXOs, rune burn whose runestone decodes to a BURN edict, HMAC acceptance and rejection (tampering, staleness, wrong secret) |
| Web | `pnpm --filter @scribe/web test` | Exact Decimal/BigInt serialisation, password hashing, number formatting |
| End-to-end | `pnpm scribe:e2e` (app running; set `SCRIBE_E2E_USER`/`PASSWORD` for the operator test) | All pages without client errors, navigation, search, historical tx decode, 404s, visitor vs operator access, chat, pause/resume |
| Types | `pnpm scribe:typecheck` | All Scribe workspaces |

## 6. API reference

All responses are JSON. Errors have the shape `{ "error": { "code", "message" } }`. Public routes are
rate limited per IP. *Operator* routes require the session cookie from `/api/auth/login` and a
same-origin request.

### Public

| Method & path | Description |
| --- | --- |
| `GET /api/health` | Database reachability and agent heartbeat |
| `GET /api/status` | Agent state, indexed height, chain tip, data-source status |
| `GET /api/search?q=` | Classifies the query: block height or hash, txid, address, rune id or name, inscription id |
| `GET /api/network` | Tip, fees, mempool, difficulty, hashrate, recent blocks (each a `Measured` value) |
| `GET /api/blocks?limit=` | Recent indexed blocks with rune and inscription counts |
| `GET /api/blocks/:heightOrHash` | Block header, stats, Scribe's analysis |
| `GET /api/tx/:txid` | Decoded transaction: inputs, outputs, runestone, inscription envelopes, rune events |
| `GET /api/address/:address` | Balance and recent transactions; rune balances when an indexer is configured |
| `GET /api/runes?q=&sort=&page=` | Runes seen by Scribe |
| `GET /api/runes/:idOrName` | Rune detail: etching, terms, recent events, per-block activity, indexer enrichment |
| `GET /api/runes/events?kind=&rune=&page=` | Etchings, mints, transfers, burns, cenotaphs |
| `GET /api/runes/activity` | Per-block rune activity series |
| `GET /api/inscriptions?type=&q=&page=` | Inscriptions revealed in indexed blocks |
| `GET /api/inscriptions/:id` | Inscription detail (number when an indexer is configured) |
| `GET /api/inscriptions/:id/content` | Raw content, raster images only, sandboxed |
| `GET /api/observations?page=` | Published observations with evidence |
| `GET /api/events?status=&page=` | Detected events and their scores |
| `GET /api/treasury` | Wallets, balances, history, policy, proposals, revenue sources (public record) |
| `POST /api/ai/chat` | `{ message, threadId? }`. Answers from current data with cited evidence; 12/min |
| `GET /api/ai/threads`, `GET/DELETE /api/ai/threads/:id` | This browser's conversations |
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` | Operator session |

### Operator

| Method & path | Body / effect |
| --- | --- |
| `GET /api/agent` | Full agent state, loops, jobs, logs, pending posts |
| `POST /api/agent/control` | `{ action: "pause" \| "resume", reason? }` |
| `PATCH /api/agent/config` | Intervals, thresholds, detector settings, posting limits, `autoPublish` (refused until X is verified) |
| `GET/POST /api/agent/jobs` | List jobs, or enqueue `{ type: "reindex_block", height }` \| `{ type: "sync_treasury" }` |
| `POST /api/agent/jobs/:id` | `{ action: "retry" \| "cancel" }` |
| `POST /api/agent/events/:id` | `{ action: "retry" \| "promote" }` |
| `GET /api/posts` · `POST /api/posts/:id` | `{ action: "approve" \| "reject" \| "edit" \| "publish" \| "requeue", text? }` |
| `POST /api/treasury/wallets` · `DELETE /api/treasury/wallets/:id` | Register a watch-only or signer-managed wallet (the signer's address must match) |
| `PATCH /api/treasury/policy` | Limits (per-tx ≤ daily ≤ monthly), reserve, approval threshold, allowlist, fee cap |
| `POST /api/treasury/pause` | `{ paused, reason }`: emergency pause for all treasury actions |
| `POST /api/treasury/proposals` | `{ action, amountSats, destination, feeRate, rationale, params? }`. Policy-checked when created |
| `POST /api/treasury/proposals/:id` | `{ action: "approve" \| "reject" \| "cancel" \| "recheck" \| "simulate" \| "execute" }` |
| `POST/DELETE /api/treasury/revenue` | Record a revenue source (always `NOT_INTEGRATED` until an integration exists) |
| `GET/PATCH /api/settings` | AI model, effort, chat access |
| `POST /api/settings/test` | `{ target: "chain" \| "indexer" \| "llm" \| "x" \| "signer" }`: live connectivity test |

Signer (internal; headers `x-scribe-timestamp`, `x-scribe-signature`): `GET /health`, and
`POST /simulate` and `POST /execute` with body `{ proposalId, actor }`.

## 7. Status

What works, what needs credentials and what is not built yet is listed in
[SCRIBE_STATUS.md](SCRIBE_STATUS.md).
