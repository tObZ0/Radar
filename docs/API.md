# HTTP API

All endpoints return JSON. Rune amounts are decimal strings in base units, and `divisibility` is returned alongside them. Errors have the shape `{ "error": "<CODE>", "message": "<human-readable>" }` with an appropriate status, for example:
- 400 `INVALID_INPUT` / `BAD_INPUT`
- 401 `UNAUTHENTICATED`
- 403 `CSRF` (missing or foreign Origin on a write)
- 404 `NOT_FOUND`
- 409 `CONFLICT`
- 429 `RATE_LIMITED`, with a `Retry-After` header
- 503 `PROVIDER_UNAVAILABLE` / `DATABASE_UNAVAILABLE`

**Writes** (POST, PATCH, DELETE) require a session cookie (`rl_session`) and an `Origin` header that matches `APP_URL`.

**Rate limits** apply per user, or per IP when signed out, per route group per minute. The default is 120; the overrides are listed below.

**Lists** take `limit` (≤100). Offset-paged lists take `page`. Activity feeds use keyset cursors (`before=<height>:<txIndex>`, returned as `nextBefore`).

## Public (no account)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/status` | Index coverage, chain tip, lag, worker heartbeat and jobs, provider health (240/min) |
| GET | `/api/overview` | Dashboard data anchored to the latest indexed block |
| GET | `/api/blocks?limit=` | Latest indexed blocks (≤100) with rune txs, mint txs, transfers, etchings and the most active rune per block |
| GET | `/api/search?q=` | Runes (name, spaced name, id), addresses, txids (180/min) |
| GET | `/api/runes` | `sort=recent\|holders\|volume\|supply\|active\|trending\|distributed`, `q`, `mintable`, `complete`, `page`, `limit` |
| GET | `/api/runes/{id or name}` | Detail, terms, concentration, distribution, market (or the reason it is unavailable) |
| GET | `/api/runes/{id}/holders` | Ranked holders with share |
| GET | `/api/runes/{id}/activity` | Mints, transfers, burns; `kind`, `before` |
| GET | `/api/runes/{id}/series` | Transactions, volume, wallets per `bucket` (hour/day), `points` |
| GET | `/api/runes/{id}/flows` | Largest senders and receivers by net flow |
| GET | `/api/tx/{txid}` | Decoded runestone, edicts, inputs and outputs carrying runes |
| GET | `/api/wallets/{address}` | Balances, labels with evidence, unevaluable labels, metrics (60/min) |
| GET | `/api/wallets/{address}/activity` | `before` cursor |
| GET | `/api/smart-money` | Ranked wallets and large transfers; `hours`, optional `rune` (60/min) |
| GET | `/api/etchings` | Latest etchings; `q`, `mintable`, `before` cursor |
| GET | `/api/flow` | Graph nodes and edges for a `rune` or `address`; `hours`, `minShare`, `maxEdges` (40/min) |
| GET | `/api/compare?a=| GET | `/api/compare?runes=a,b` | Side-by-side rune metrics |b=` | Side-by-side metrics for two runes |
| GET | `/api/stream` | SSE: `tip` and `notifications` events |
| GET | `/api/analyst` | `{ configured }` plus the user's history when signed in |
| POST | `/api/analyst` | `{ question, context? }` → grounded answer or an `unavailable`/`refused`/`error` status (6/min) |

## Account

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | `{ email, password (≥10), displayName? }` (5/min); disabled when `ALLOW_SIGNUP=false` |
| POST | `/api/auth/login` | `{ email, password }` (20/min); lockout after repeated failures |
| POST | `/api/auth/logout` | |
| GET / PATCH | `/api/me` | Preferences: `displayName`, `dashboard.widgets`, `webhookUrl` (validated, public https only), `telegramChatId` |
| GET / POST | `/api/watchlists` | Lists with live-decorated items |
| PATCH / DELETE | `/api/watchlists/{id}` | |
| POST | `/api/watchlists/{id}/items` | `{ kind: RUNE\|WALLET\|TX, ref, note? }`; refs are resolved and validated |
| PATCH / DELETE | `/api/watchlists/{id}/items/{itemId}` | |
| GET / POST | `/api/notes` | Research notes attached to a rune, wallet or tx |
| PATCH / DELETE | `/api/notes/{id}` | |
| GET / POST | `/api/alerts/rules` | `{ name, type, target?, params, channels, cooldownSec? }` |
| PATCH / DELETE | `/api/alerts/rules/{id}` | |
| GET / POST | `/api/alerts/notifications` | Feed; POST marks notifications read |

## Webhook deliveries

```
POST <your webhookUrl>
content-type: application/json
x-rune-signature: t=<unix>,v1=<hex HMAC-SHA256(WEBHOOK_SIGNING_SECRET, "<t>.<raw body>")>

{ "id", "rule": { "id", "name", "type" }, "title", "body", "evidence", "height", "triggeredAt" }
```

To verify a delivery, recompute the HMAC over `t + "." + rawBody` and compare in constant time. Reject old timestamps.
