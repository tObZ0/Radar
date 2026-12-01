# DARKPOOL: Implementation report

Status as of 2026-12-01. It covers what is built, how it was verified, and what is still missing.

## 0. Status matrix

| Capability | Status | Evidence |
| --- | --- | --- |
| Vault, batch settlement, OTC settlement, matcher registry (Solidity) | **Implemented, tested locally** | 63 Foundry tests: unit, adversarial, fuzz, invariant, and Elysium mainnet fork |
| Contracts on Elysium **mainnet (99901)** | **Deployed 2026-12-01 (guarded launch, unaudited)**: block 14,879,899. Vault `0x82Dd6E4a4F88DD5D4a67F79ceB00f063a3848f5e`, Settlement `0xc0E4CF9e44D2C8B84b4562F9eD22b3be24d9ac66`, Registry `0xA95853fbe3Ee2a1Fe0aE0F511Ce673B3a6b8BC7D`. Source verified on the explorer. Caps 1,000 WHYPE / 50,000 USDC; fee 0. **No matcher registered yet**, so trading is not live; deposits and withdrawals work | `contracts/deployments/99901.json`, `contracts/broadcast/Deploy.s.sol/99901/` |
| Contracts on Elysium **testnet (99801)** | **Not deployed** | Needs testnet HYPE for deployer and relayer. The deploy script is ready |
| Canonical WHYPE/USDC integration | **Verified on a mainnet fork** | `test/fork/ElysiumFork.t.sol` deposits real HYPE into the vault through the canonical WHYPE |
| HPKE order encryption, padding, deployment binding | **Implemented** | RFC 9180 official test vector passes; tamper, wrong-key and wrong-deployment tests |
| Batch-auction matching engine | **Implemented** | Example and property tests (600 random books) check every fill against the contract rules |
| Intake API, Sealed Matcher (S1), relayer, indexer | **Implemented, tested on local chain** | `services/server/test/e2e.test.ts`: 7 tests on anvil + Postgres |
| Web app: 10 pages, wallet connection, real transactions | **Live (static, mainnet)** at https://darkpool-gules.vercel.app with a "trading not live" banner driven by on-chain state; deposits and withdrawals work. Tested end to end on the local chain | `apps/web/e2e/trade.mjs`: two browsers connect, deposit, sign, encrypt, match and settle |
| Attested matcher (S2, TEE) | **Needs external infrastructure** | Registry supports the `Attested` mode and measurement; no enclave host yet |
| HyperCore reference price | **Needs external infrastructure** | API proxy implemented; the precompile has not shipped and the sandbox could not reach `api.hyperliquid.xyz`. The UI shows "Reference unavailable" |
| WalletConnect | **Needs configuration** | Enabled when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set; MetaMask and other injected wallets work without it |
| Shielded balances (S3) | **Not implemented** | Research item only |

Local development runs on anvil (chain 31337) with **DEV-MOCK** tokens. The app labels this environment "Dev · mock" everywhere.

## 1. Changes from the approved architecture

| Change | Why |
| --- | --- |
| **`Order.maxBuyAmount`**, plus `OrderState.bought` on-chain | Found by the end-to-end test. A "buy 10 @ ≤41" order filled at 40 kept 10 USDC of budget and could have bought more than 10. The contract now caps cumulative gross received, and a fill that reaches the cap counts as completing the order |
| Markets live in `DarkPoolSettlement` (there is no separate `MarketRegistry`) | One fewer cross-contract trust edge. Listing is still owner-only and timelocked through the owner |
| Self-trade prevention applies only to a maker's **crossing** orders | At one uniform price, a maker's bid and ask can both fill only if they cross. Non-crossing two-sided quotes (hidden liquidity) stay live |
| Clearing price is **snapped to a decimal tick within 1 bp**, with fills in multiples of `g = 1e18 / gcd(p, 1e18)` | Makes every quote conversion exact, so both sides balance with no rounding. This replaced a rounding-slack approach that failed when a maker sat exactly at its limit |
| Status envelopes are padded to 1 KB (not 512 B) | The receipt signature, transaction hash and price did not fit; found by the end-to-end test |
| Withdrawals are instant (no two-step delay) | Keeps the "never blocked" property. Batch griefing by withdrawing after matching is handled off-chain: the relayer simulates first, and the matcher excludes the maker for 60 s and retries |

## 2. Verification

```
contracts/      forge test                       63 passed (unit 31, adversarial 27, fuzz 2×1000 runs, invariant 3×128×64), fork 2 passed
packages/       pnpm -r test                     crypto 9, matching 14, sdk 10
services/server pnpm --filter @darkpool/server test   7 passed (anvil + Postgres, real contracts)
apps/web        node e2e/trade.mjs              PASS (two browsers, real UI, settlement checked on-chain)
```

Adversarial coverage, contracts:
- **Signatures:** wrong signer, malleable high-s, tampered order fields, ERC-1271 wallets (valid and invalid).
- **Batches:** relayer tampering with fill amounts or price; batch signed by a non-matcher; revoked matcher; replay on another chain id; replay on another deployment.
- **Matcher manipulation:** non-uniform price within a batch, unbalanced (minting) batches, duplicate fill of an order in one batch, overfill, fill below the limit including fee.
- **Order lifecycle:** expired orders, not-yet-valid orders, cancelled orders, a third party trying to cancel, epoch bump.
- **Execution constraints:** TWAP cap and interval, minimum fill, OTC-only orders entering a batch, disabled market.
- **OTC:** third-party submission, counterparty mismatch, amount mismatch.
- **Malicious tokens:** fee-on-transfer, false-return, reentrancy, non-allowlisted.
- **Vault and admin:** vault-only `applyMoves`, unbalanced moves even from settlement, `setSettlement` once, withdrawal while paused, guardian cannot unpause, fee cap, registry rotation delay, and mode checks.

Invariants:
- The vault is always solvent.
- Internal accounting equals the sum of balances.
- No order is filled beyond its size.
- Every honest funded batch settles, and no unbalanced batch ever does.

Integration privacy assertions:
- Before matching, the operator DB contains no maker address.
- An order that does not cross never appears in the batch table.
- A user's status cannot be decrypted with another user's view key.
- Off-chain cancels have the same size as orders.
- Envelopes sealed for another chain are dropped with no reply.

## 3. Metadata leakage analysis (S1)

| Observer | Learns | Does not learn |
| --- | --- | --- |
| Public chain | Deposits and withdrawals; for filled orders, the full signed order (maker, size, limit, expiry), fill amounts, the batch price and the time | Anything about unfilled, cancelled or expired orders, apart from on-chain cancels, which show an opaque hash and the maker |
| Intake API / DB (non-matcher) | Number of envelopes, arrival times, IP addresses (in memory only, never logged), which handles poll status, when each status changes (from status sequence numbers) | Contents of orders, statuses, history and OTC messages (all ciphertext of fixed size); the link from handle to wallet |
| Matcher operator | **Everything about every order** | — |
| Relayer | Matched orders for a few seconds before they are on-chain | Unmatched orders |

Residual correlation risks:
- **Status timing.** A status changes when a batch settles, so a watcher who links status-poll timing to on-chain fills can link a handle to a fill. Mitigation: poll on a fixed interval regardless of state (implemented: every 2 s).
- **History backup id.** It is derived from a signature, so it is unlinkable without that signature, but its write timing is visible.

## 4. Known limitations

1. **Operator trust (S1).** The matcher operator can read orders. S2 needs an enclave host and a reproducible-build pipeline.
2. **Filled orders are fully disclosed on-chain**, because the signed order struct is in calldata. Size concealment works by splitting into independently salted orders.
3. **No on-chain reference price yet.** The reference-band guard waits for the HyperCore precompile.
4. **Liveness depends on the matcher.** Users can always cancel and withdraw on-chain.
5. **Griefing by withdrawing between matching and settlement** costs a retry round (about 1 s) per incident.
6. **Smart-contract wallets** sign orders through ERC-1271, but non-deterministic signatures break wallet-derived key recovery.
7. **No audit.** Do not deploy to mainnet with real funds before an external audit.
8. **Single market** (WHYPE/USDC). Uniswap v3/v4 addresses on Elysium are unverified, so the lit-market fallback is not built.
9. **Rate limiting is per process and in memory.** Use Redis or a gateway for multi-instance deployments.

## 5. Deploying to Elysium

```bash
# 1. Matcher keys (store the secrets in a secret manager; S2: generate inside the enclave)
pnpm --filter @darkpool/server keygen

# 2. Contracts (testnet first). For 99801 also set WHYPE and USDC to the official testnet tokens.
cd contracts
MATCHER_SIGNER=0x… MATCHER_ENC_KEY=0x… GUARDIAN=0x… FINAL_OWNER=<Safe> \
  forge script script/Deploy.s.sol --rpc-url $ELYSIUM_TESTNET_RPC_URL --broadcast --private-key $DEPLOYER_PK
# On 99901: ROTATION_DELAY defaults to 48 h, so call registry.activateMatcher() after the delay.
# The FINAL_OWNER Safe must call acceptOwnership() on all three contracts.

# 3. Services (separate processes; only the matcher gets MATCHER_SEED / MATCHER_SIGNER_KEY)
CHAIN_ID=99801 RPC_URL=… DATABASE_URL=… pnpm --filter @darkpool/server api
CHAIN_ID=99801 … MATCHER_SEED=… MATCHER_SIGNER_KEY=… pnpm --filter @darkpool/server matcher
CHAIN_ID=99801 … RELAYER_PRIVATE_KEY=… pnpm --filter @darkpool/server relayer
CHAIN_ID=99801 … pnpm --filter @darkpool/server indexer

# 4. Web (addresses are pinned from contracts/deployments/<chainId>.json at build time)
NEXT_PUBLIC_API_URL=https://… NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=… pnpm --filter @darkpool/web build
```

The matcher refuses to start unless `MatcherRegistry.current()` matches its own keys.
