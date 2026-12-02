# Aetherpad Launch Contracts — Audit Scope

Independent token launchpad on **Elysium mainnet** (Kinetiq's Arbitrum-Orbit L2 settling to HyperEVM, chain 99901, HYPE gas).

## In scope (~540 nSLOC, Solidity 0.8.24, OpenZeppelin 5.4, viaIR, cancun)

| File | nSLOC | Purpose |
|---|---|---|
| `contracts/LaunchSale.sol` | 253 | One sale per launch (EIP-1167 clone): contribute, finalize, claim w/ vesting, refund, cancel, pause, liquidity provisioning |
| `contracts/LaunchFactory.sol` | 121 | Deploys token + sale clone atomically, distributes supply, fee config, global pause |
| `contracts/LiquidityLocker.sol` | 51 | Time-locks LP tokens or raw liquidity legs (native or ERC20) |
| `contracts/TokenVesting.sol` | 47 | Cliff + linear vesting for creator allocation |
| `contracts/interfaces.sol` | 33 | `SaleParams`, UniswapV2 router/factory interfaces |
| `contracts/AssetRegistry.sol` | 24 | Owner allow-list of quote assets |
| `contracts/LaunchToken.sol` | 14 | Fixed-supply ERC20, no owner/mint/tax |

**Out of scope:** `StakingPool.sol` (not used at launch), `contracts/test/*` (mocks).

## How it works

1. `LaunchFactory.createLaunch(token, sale, allocation)` mints the full supply to the factory, clones `LaunchSale`, funds it with `saleTokens + lpReserve`, vests the creator share in `TokenVesting`, and sends treasury and community shares.
2. Contributors call `contribute(amount, proof)` in the quote asset (native HYPE or a registry-enabled ERC20) within `[start, end]`, respecting per-wallet min/max, hard cap and an optional Merkle whitelist.
3. `finalize()` is permissionless once `raised >= hardCap` or `end` has passed with `raised >= softCap`. It accrues the fee and creator proceeds (both withdrawn via pull), provides liquidity, and burns surplus tokens.
   - Liquidity: if a UniswapV2 router is configured, the pair is fresh (no supply and no token balances), and the router call succeeds, a pool is seeded at the sale price and the LP tokens are locked. Otherwise **both legs are locked** in `LiquidityLocker` for the creator. Finalize must never revert due to the DEX.
4. Buyers `claim()`: `tgeBps` at finalize, then linear over `vestDuration`.
5. `refund()` if cancelled, or if `end` passed with `raised < softCap`.

## Roles and trust assumptions

| Role | Powers |
|---|---|
| Factory owner (multisig) | Pause factory; pause/unpause any sale; cancel any unfinalized sale; set router, fee recipient, fee (≤ 5%) and creation fee **for future sales only** (each sale snapshots router, fee and recipient at creation); manage `AssetRegistry` |
| Creator | Cancel own sale before finalize (everyone can then refund); withdraw proceeds; withdraw locked liquidity after unlock |
| Anyone | Finalize a successful sale; push the accrued fee to the fee recipient |

## Invariants we expect to hold

1. The sale's token balance always covers `tokensFor(contributed[u]) - claimed[u]` summed over all users.
2. `finalize` cannot be blocked by the creator, the fee recipient, a pre-existing pair, or a failing router.
3. A contributor can always recover either their tokens (successful sale) or their full contribution (failed or cancelled sale).
4. Quote received always equals the recorded contribution (fee-on-transfer tokens are rejected).
5. Total token supply is fixed at creation; nobody can mint.
6. Changing factory config never affects existing sales.

## Known design choices (not bugs)

- If no DEX router is configured, liquidity legs are time-locked rather than pooled.
- Owner pause is a trusted emergency control and can delay finalize.
- Bridged quote assets (KNTQ, kHYPE, USDC) carry bridge and issuer risk; USDC can blacklist addresses (mitigated by pull payments).

## Prior work

- Internal review: findings and fixes are listed in `apps/launchpad/README.md`.
- 15 Hardhat tests: `pnpm --filter @elysium-launchpad/contracts test`
- Full mainnet-fork rehearsal with real KNTQ: `pnpm --filter @elysium-launchpad/contracts rehearse:mainnet`
- All contracts executed against Elysium mainnet and testnet via `eth_estimateGas`.

## Areas we'd like extra attention on

- `LaunchSale._tryPool` fallback logic and the approval handling around try/catch
- Rounding across `tokensFor`, LP reserve sizing and vesting math with non-18-decimal quotes (USDC, 6 decimals)
- Clone initialization and `onlyGuardian` resolution via `ILaunchFactory(factory).owner()`
- Reentrancy through native transfers and the locker
