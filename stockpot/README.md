# Stockpot

**Launch a token. Fill its stockpot.** A utility token launchpad on Robinhood Chain.

Teams shipping real products launch their token on Stockpot and pick a **basket** of up to five assets: Robinhood Chain Stock Tokens (NVDA, TSLA, SPY…) and/or ETH. Every trade pays a 1% fee. Every hour, the token's share of fees buys that basket on-chain and sends it straight to the token's top 100 **loyal** holders. Another share funds the project's treasury, so trading volume pays for the product.

Stockpot is a separate product from RADAR. It lives in this folder and has its own workspace.

## What's different from a meme launchpad

| | |
| --- | --- |
| **Holders paid in stocks** | Each token's basket is fixed at launch (assets + weights, validated on-chain against an allowlist). |
| **Loyal holders, not snipers** | Payout weight is the *lowest* balance a wallet held over the last hour. Buying minutes before a round earns nothing. Partly selling lowers your weight to what you kept. |
| **Treasury funding** | 20% of every fee goes to the project's treasury (pull-based, can't block trades). |
| **Visible team lock** | Optional team allocation of up to 10%, sent at launch to a `TeamVesting` contract (cliff + linear, minimum 6 months). |
| **Clean token** | Plain fixed-supply ERC-20 + permit. No owner, no mint, no tax, no blacklist. At graduation the LP tokens are burned. |
| **Compliance-safe payouts** | Stock Tokens may refuse transfers (jurisdiction rules). A failed payout is credited to `claimable[asset][holder]`, and the holder can claim it later **to any address**. |
| **Platform token** | Set `$POT` (itself launched on Stockpot) as the platform pot: 20% of every fee on every token fills the `$POT` holders' basket. |

### Fee split (owner-configurable, holders must keep the largest share)

| Share of the 1% fee | Goes to |
| --- | --- |
| 50% | the token's stockpot → its basket → its top 100 holders |
| 20% | the project treasury |
| 20% | the `$POT` stockpot (until `$POT` is set, this goes to the token's own stockpot) |
| 10% | protocol (operations, keeper gas) |

## Layout

```
contracts/   Foundry: StockpotLaunchpad, StockpotVault, StockpotToken, TeamVesting,
             UniswapV3SwapAdapter, UniswapV2Graduator; tests; deploy scripts
keeper/      TypeScript bot: ranks holders from Transfer logs, runs hourly rounds
web/         Next.js app: landing, launch wizard, token pages (trade, basket, payouts, claims)
abi/         ABIs exported from contracts/out (pnpm abi)
scripts/     e2e-local.sh, seed-local.sh
```

## How it works

```
 trader ──buy/sell──▶ StockpotLaunchpad (bonding curve, 1% fee in ETH)
                        │  50% ─────────────▶ StockpotVault.potBalance[token]
                        │  20% treasury, 10% protocol (pull withdrawals)
                        │  20% ─────────────▶ StockpotVault.potBalance[$POT]
                        └─ sells out ──▶ IGraduator: curve ETH + 200M tokens → DEX pool, LP burned

 keeper (hourly) ── reads Transfer logs, ranks top 100 by loyal balance ──▶
   StockpotVault.executeRound(pot, holders, weights, minOuts)
     for each basket asset: ISwapAdapter buys it with the pot's ETH (balance-checked, slippage floor)
     pays every holder pro-rata; failed sends become claimable; every send emits Payout
```

**Curve.** Constant product on virtual reserves (defaults: 1.5 ETH × 1.073B tokens). 800M tokens sell on the curve, minus any team allocation. 200M are reserved for DEX liquidity. With the defaults about 4.4 ETH graduates a token. Change `VIRTUAL_ETH` at deploy to scale this.

**Trust model.** The keeper only submits the holder list and weights. It cannot change assets, weights or amounts, or send funds anywhere except to listed holders. The vault spends the whole pot each round, and at most one round per pot per 55 minutes. Anyone can recompute a round from public Transfer logs with `keeper/src/ranking.ts`.

## Run it locally

Requires Foundry, Node 22 and pnpm.

```bash
cd stockpot/contracts && ./install.sh && forge test
```

```bash
cd stockpot && pnpm install && pnpm test
```

```bash
cd stockpot && ./scripts/e2e-local.sh
```

That script starts anvil, deploys with mock Stock Tokens, launches a token, trades from three wallets, advances an hour, and runs the keeper. It checks that the two loyal holders got NVDA/TSLA/ETH and the last-minute buyer got nothing.

To click around the app with demo data:

```bash
anvil
```

```bash
cd stockpot && ./scripts/seed-local.sh > web/.env.local && pnpm dev
```

Open http://localhost:3100 with a wallet on chain 31337 at http://127.0.0.1:8545.

## Verified in this build

- `forge test`: 17 tests, including a fuzz test on curve solvency, graduation with refund, restricted-recipient claims, keeper guards and a 100-holder round (~11.7M gas for 3 assets).
- Keeper `vitest`: 8 ranking tests (anti-snipe, partial sells, exclusions, ordering, ties).
- Web `vitest`: 4 tests (on-chain metadata encoding, link sanitizing, curve quote).
- `scripts/e2e-local.sh`: passes.
- Browser flow on the local chain (Playwright, injected wallet): launch with an initial buy, buy, and sell all succeeded.

## Before mainnet (not done yet)

1. **Addresses.** Robinhood Chain Stock Token addresses, WETH, and the Uniswap SwapRouter02/QuoterV2 (and a v2 router for the graduator) must come from the official deployment lists. None are hard-coded. Then list each asset with `vault.configureAsset(token, adapter, abi.encode(uint24 feeTier), true, "NVDA")`.
2. **Can the vault hold Stock Tokens?** Confirm that a contract may hold and transfer Stock Tokens under their issuer terms, and which recipients they allow. The claim path covers refusals, but the vault itself must be allowed to buy them.
3. **Legal review.** Paying holders in tokenized equities from trading fees may be treated as a security or a dividend-like arrangement in some jurisdictions. Get counsel before launch, and geofence if required.
4. **Audit** the contracts. Run the keeper with a dedicated low-balance key, and set `QUOTER_V2` + `WETH` so every swap has a slippage floor. Without a quoter the keeper refuses to run unless `ALLOW_UNPROTECTED_SWAPS=true`, which is meant for local mocks only.
5. **After graduation**, fees stop: the curve closes and the DEX pool has its own LP fee. The natural next step is a Uniswap v4 hook that charges the same fee on the pool and routes it to the vault, so pots keep filling forever.
6. Use a multisig as `OWNER` (both contracts use two-step ownership transfer).

## Deploy

```bash
cd stockpot/contracts
OWNER=0x... KEEPER=0x... PROTOCOL_RECIPIENT=0x... UNISWAP_V3_ROUTER=0x... WETH=0x... \
  forge script script/Deploy.s.sol --rpc-url $RPC_URL --broadcast --private-key $DEPLOYER_KEY
```

Then:

- **Web:** set `NEXT_PUBLIC_CHAIN_ID` (4663 mainnet / 46630 testnet), `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_LAUNCHPAD` and `NEXT_PUBLIC_VAULT`, and deploy `web/` to any Next.js host.
- **Keeper:** run `pnpm keeper` on a persistent host, configured from `keeper/.env.example`.
