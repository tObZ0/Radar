# SCRIBE: implementation status

Verified on 2026-12-18 against Bitcoin mainnet (the worker followed the chain to the tip at height
980660). "Verified" means it ran against real services in this environment. "Implemented, not verified"
means the code exists and is unit tested where possible, but no credentials or network access were
available to run it end to end.

## Working, verified live

| Area | Notes |
| --- | --- |
| Chain data via mempool.space (Esplora) | Keyless. Tip, blocks, raw blocks, transactions, addresses, fees, mempool, difficulty, hashrate |
| Native block parsing | Merkle root checked on every block |
| Runes decoding | Etchings, mints, edicts, burns, cenotaphs decoded from raw transactions. Rune names resolved for unknown ids |
| Inscription envelopes | Content type, size and id from reveal transactions |
| Detectors and observations | Live observations were produced: large BTC transfers, a rune mint surge, new rune etchings. Routine events are kept silent |
| Post drafting and review queue | Drafts are created as `PENDING_REVIEW`. Approve, reject and edit (280-character limit, duplicate check) work |
| Job queue | Reindex, treasury sync, retry and cancel |
| Reorg handling | Rollback tested in the DB suite |
| Chat | Without a model key: a deterministic answer built from current data, with evidence. Threads are kept per browser |
| Operator auth | CLI-created accounts, sessions, rate-limited login, cross-origin refusal |
| Agent control | Pause and resume, interval and threshold configuration |
| Treasury | Policy engine, proposals, approvals, simulation, emergency pause and the public record |
| Treasury signer, dry run | Loads its key and answers health checks. Refuses on policy violations (verified: a reserve violation was refused at execution). Builds and signs transfers and rune burns (unit tests) |
| Integration onboarding | Settings → Integrations with a live **Test** button for each integration |

## Implemented, need credentials or access to verify

| Integration | What is needed |
| --- | --- |
| Claude (chat with tools, AI writer) | `ANTHROPIC_API_KEY`. The request code, tool loop, refusal fallback and grounding check are unit tested. The live call is not verified |
| X publishing | `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` with write permission. The OAuth 1.0a signer matches Twitter's published test vector. Auto-publish stays locked until `verify_credentials` succeeds |
| Hiro | `HIRO_API_KEY`. The endpoint returned "Missing Authentication Token" without one |
| UniSat | `UNISAT_API_KEY`. The host was not reachable from the build environment |
| ord server | `ORD_URL`, pointing to your own `ord` instance |
| Bitcoin Core RPC | `BITCOIN_RPC_URL` (+ user/password) |
| Real broadcast | `SIGNER_BROADCAST=true` and a funded wallet. Only the dry run has been exercised |
| Redis rate limiting | `REDIS_URL`. Verified locally; without it, limits are per instance |

## Not built yet (and shown as such in the UI)

* **Buyback, ordinal purchase and hashrate rental** can be proposed and recorded, but have no execution
  integration. The policy engine marks them non-executable and the signer refuses them.
* **Revenue:** no revenue source is integrated. Recorded sources stay `NOT_INTEGRATED`.
* **Without an indexer:** rune total supply, holder counts, inscription numbers and per-address rune
  balances are shown as unavailable. Scribe derives what it can from the blocks it has indexed (premine,
  mint terms, mints and burns since it started following).
* **History:** Scribe indexes from the tip forward, plus `SCRIBE_INITIAL_BACKFILL_BLOCKS` and any blocks
  queued for reindexing. A historical transaction can still be decoded on demand from its block.
* There is intentionally **no demo mode**.
