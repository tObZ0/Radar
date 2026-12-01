# DARKPOOL

**Trade privately. Settle transparently.** A private order-matching and settlement protocol for [Elysium](https://elysium.kinetiq.xyz/docs), Kinetiq's Arbitrum Orbit L2 on Hyperliquid (chain 99901, HYPE gas).

Traders deposit into a vault and sign EIP-712 limit orders. The browser encrypts each order with HPKE to a matcher key published on-chain. A Sealed Matcher clears each market in one-second uniform-price batch auctions. A settlement contract then re-verifies every signature, limit, expiry and fill cap, enforces one price per batch, and moves balances atomically. Unfilled orders are never published.

DARKPOOL reduces pre-trade information leakage. **It does not provide anonymity**, and in the current operator-trusted mode **the matcher operator can read orders**. See [the trust model](docs/02-ARCHITECTURE.md#1-privacy-architecture) and [known limitations](docs/03-IMPLEMENTATION.md#4-known-limitations).

| Doc | |
| --- | --- |
| [01-ELYSIUM-RESEARCH](docs/01-ELYSIUM-RESEARCH.md) | Network facts checked on-chain, canonical contracts, DEX liquidity, MEV, comparison of privacy techniques |
| [02-ARCHITECTURE](docs/02-ARCHITECTURE.md) | Privacy, matching, settlement, threat model, roadmap |
| [03-IMPLEMENTATION](docs/03-IMPLEMENTATION.md) | Status matrix, changes from the design, verification, leakage analysis, limitations, deployment |

## Status

Implemented and tested end to end on a local chain, and fork-tested against Elysium mainnet's canonical WHYPE. **Not yet deployed to Elysium testnet or mainnet** (this needs funded keys and, for mainnet, an audit).

## Layout

```
contracts/          Foundry: DarkPoolVault, DarkPoolSettlement, MatcherRegistry (+ tests, deploy script)
packages/chain      Elysium chain definitions, canonical tokens, generated ABIs
packages/crypto     HPKE / HKDF / AES-GCM wrappers over audited libraries (RFC 9180 vector tested)
packages/sdk        EIP-712 order types, sealed envelopes, encrypted statuses, pricing
packages/matching   Deterministic uniform-price batch auction (property tested)
services/server     api · matcher · relayer · indexer (separate processes)
apps/web            Next.js terminal: 10 pages, wagmi/RainbowKit, real transactions
```

## Run locally (DEV-MOCK)

```bash
pnpm install
# Postgres at DATABASE_URL (default postgres://darkpool:darkpool@127.0.0.1:5432/darkpool); Foundry installed
./scripts/dev-local.sh                       # anvil + contracts + api/matcher/relayer/indexer
cd apps/web && NEXT_PUBLIC_ENABLE_LOCAL=1 NEXT_PUBLIC_DEFAULT_CHAIN_ID=31337 pnpm build && pnpm start   # http://127.0.0.1:3100
node e2e/trade.mjs                           # browser E2E: two wallets trade privately
```

## Tests

```bash
cd contracts && forge test                   # unit, adversarial, fuzz, invariant
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-path test/fork/*   # mainnet fork
pnpm -r test                                 # packages + service integration (needs anvil + Postgres)
```
