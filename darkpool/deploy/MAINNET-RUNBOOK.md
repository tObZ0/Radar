# DARKPOOL: Elysium mainnet runbook (guarded launch)

Decisions locked in:
- **Owner:** a Safe.
- **Guarded launch:** vault caps of 1,000 WHYPE and 50,000 USDC, which the owner can raise.
- **Matcher rotation delay:** 48 h.
- **Hosting:** services on your own server.

> The contracts are **not audited**. The caps limit how much is at risk, but they do not make the code safe. Withdrawals are never capped or pausable.

## Who does what

| # | Step | Who | Output |
| --- | --- | --- | --- |
| 1 | Create the owner **Safe** on Elysium mainnet (Safe 1.3.0 L2 singleton `0x3E5c…D36E`, factory `0xa6B7…6AB2`) | You | Safe address |
| 2 | Choose a **guardian** address. It can pause settlement and revoke the matcher instantly, and nothing else. Use a key you can act on quickly (a hardware-wallet EOA or a 1-of-N Safe) | You | Guardian address |
| 3 | On your server: clone the repo, then run `cd darkpool/deploy && docker compose run --rm keygen` | You | **Secret** section → `env/matcher.env`. **Public** section (`MATCHER_SIGNER`, `MATCHER_ENC_KEY`) → send to Claude |
| 4 | Create a **relayer** hot wallet on the server (any wallet, e.g. `cast wallet new`), put its key in `env/relayer.env`, and fund it with ~0.2 HYPE | You | Relayer funded |
| 5 | Fund the deployer `0x7C1eCA382C2D441DFCF2517aE7236Bd4030C5448` with **0.1 HYPE** on Elysium mainnet (the deploy costs ≈0.005 HYPE at 0.5 gwei) | You | — |
| 6 | Deploy: `FINAL_OWNER=<Safe> GUARDIAN=<guardian> MATCHER_SIGNER=… MATCHER_ENC_KEY=… forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --verify` | Claude | `contracts/deployments/99901.json` committed; contracts verified on the explorer |
| 7 | From the Safe, call `acceptOwnership()` on **MatcherRegistry, DarkPoolVault and DarkPoolSettlement** | You (Safe signers) | Safe is owner |
| 8 | Start the services: `cp env/*.example` to `env/*.env`, fill them in, then `docker compose up -d --build` | You | API on `127.0.0.1:8787` behind your TLS proxy |
| 9 | **48 h after deploy**: anyone calls `MatcherRegistry.activateMatcher()`. The matcher refuses to run until the on-chain key matches its own | Anyone | Trading is live |
| 10 | Deploy the web app (e.g. Vercel, root `darkpool/apps/web`) with `NEXT_PUBLIC_API_URL=https://<api>` and `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=…` | You or Claude | Public URL |
| 11 | Post-launch checks: deposit a small amount, run a two-wallet trade, then withdraw | Claude + you | Tx hashes recorded |

The deployer key lives only in Claude's temporary container. After step 7 it controls nothing; any HYPE left on it is dust.

## Server hardening checklist

- [ ] `env/*.env` are `chmod 600`, are not in git, and are kept in a secret manager.
- [ ] Only the matcher container gets `MATCHER_SEED` / `MATCHER_SIGNER_KEY`; only the relayer gets `RELAYER_PRIVATE_KEY` (the compose file enforces this).
- [ ] The API is reachable only through a TLS reverse proxy (nginx or Caddy). `CORS_ORIGIN` is the exact web origin.
- [ ] Use a dedicated RPC (Alchemy Elysium) in `common.env`. The public RPC is shared and rate-limited.
- [ ] Postgres has backups. The `matcher_state` table is encrypted with the matcher seed, so back up the seed separately.
- [ ] Monitoring: alert when the relayer balance drops below 0.05 HYPE and when `/health` fails.
- [ ] Monitor `MatcherProposed` / `MatcherRevoked` events on the registry.

## Emergency procedures

| Situation | Action | Effect |
| --- | --- | --- |
| Suspected matcher compromise | Guardian: `MatcherRegistry.revokeMatcher()` | Settlement halts immediately; users keep withdrawing |
| Suspected settlement bug | Guardian: `DarkPoolSettlement.pause()` | No batches or OTC settle; withdrawals keep working. Only the owner (Safe) can unpause |
| Key rotation | Owner: `proposeMatcher(...)`, then after 48 h `activateMatcher()` | Users see the proposal on-chain for 48 h first |
| Raise caps after audit | Owner: `DarkPoolVault.setDepositCap(token, newCap)` (0 = uncapped) | — |
