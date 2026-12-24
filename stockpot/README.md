# Stockpot

**Launch a token. Fill its pot. Loyal holders get ZEC, paid privately.**

Stockpot is a token launchpad on Robinhood Chain. A project launches its token on a fair bonding curve. Every trade pays a 1% fee, and half of that fee fills the token's pot. Every hour, the pot pays the token's top 100 **loyal** holders in **ZEC**. Each reward is a shielded Zcash payment, so its recipient and amount don't appear on a public ledger.

## Why it exists

Most launchpads reward whoever trades fastest. Stockpot exists to reward the people who stay, and to pay them privately:

- **Loyal holders, not snipers.** Payout weight is the *lowest* balance a wallet held over the last hour. Buying minutes before a round earns nothing, and partly selling lowers your weight to what you kept.
- **ZEC, paid privately.** On a public chain, every reward is a public record of who holds what and who got paid. Stockpot pays every reward in ZEC to a shielded Zcash address, so each holder's payment stays theirs.

ZEC is the only reward. There is no asset to pick at launch: every Stockpot token's pot pays ZEC.

Stockpot is an independent project. It is not affiliated with, endorsed by or connected to Zcash, the Electric Coin Company, the Zcash Foundation or Robinhood.

## What else holders and projects get

| | |
| --- | --- |
| **Treasury funding** | 20% of every fee goes to the project's treasury (pull-based, can't block trades). |
| **Visible team lock** | Optional team allocation of up to 10%, sent at launch to a `TeamVesting` contract (cliff + linear, minimum 6 months). |
| **Clean token** | Plain fixed-supply ERC-20 + permit. No owner, no mint, no tax, no blacklist. At graduation the LP tokens are burned. |
| **Platform token** | Set `$POT` (itself launched on Stockpot) as the platform pot: 20% of every fee on every token fills the `$POT` holders' pot, also paid in ZEC. |

### Fee split (owner-configurable, holders must keep the largest share)

| Share of the 1% fee | Goes to |
| --- | --- |
| 50% | the token's pot → ZEC → its top 100 loyal holders |
| 20% | the project treasury |
| 20% | the `$POT` pot (until `$POT` is set, this goes to the token's own pot) |
| 10% | protocol (operations, keeper gas, payout fees) |

## How ZEC payouts work

Robinhood Chain is an EVM chain, and it can't send a shielded Zcash payment. So every round has two halves: a public settlement on Robinhood Chain and a private payment on Zcash.

```
 trader ──buy/sell──▶ StockpotLaunchpad (bonding curve, 1% fee in ETH)
                        │  50% ─────────────▶ StockpotVault.potBalance[token]
                        │  20% treasury, 10% protocol (pull withdrawals)
                        │  20% ─────────────▶ StockpotVault.potBalance[$POT]
                        └─ sells out ──▶ IGraduator: curve ETH + 200M tokens → DEX pool, LP burned

 holder ── Rewards page: enters a shielded address (u1… / zs1…), encrypted in the browser
           to the desk's public key ──▶ ShieldedAddressRegistry (stores ciphertext only)

 keeper (hourly) ── reads Transfer logs, ranks top 100 by loyal balance
   1. StockpotVault.executeRound(pot, allocationRoot, recipients)
        sends the whole pot's ETH to the payout desk; publishes only the round total,
        the holder count and a Merkle root of salted (holder, weight) leaves
   2. payout desk converts the ETH to ZEC and, for every holder with a registered address,
        sends z_sendmany(..., privacyPolicy = "FullPrivacy") to their shielded address
   3. StockpotVault.confirmZecPayout(pot, round, zatoshi, payments, paymentsRoot)
        an on-chain receipt: total ZEC paid and a commitment to the payments, no per-holder data
```

- **Holders without an address** keep their share on record in the desk's private ledger. It is paid in the first batch after they add a shielded address, with a receipt for that round.
- **Small rewards** below `MIN_PAYOUT_ZAT` (0.001 ZEC by default) wait until they add up, so fees don't eat them.
- **Transparent Zcash addresses are refused** (`t1…`, `t3…`, `tex1…`), in the browser and again by the desk. A Unified Address is only paid if it has an Orchard or Sapling receiver.
- **Nobody is ever asked for a seed phrase, spending key, viewing key or private key.** A receiving address is all a holder enters.

### Trust model and privacy limits

Be precise about what is private:

- **Private:** each ZEC payment's recipient and amount (a fully shielded Zcash transaction), and the link between a holder's EVM wallet and their Zcash address (the registry stores only ciphertext, encrypted with ECDH P-256 + HKDF-SHA256 + AES-256-GCM and bound to the holder's wallet).
- **Public:** token balances and transfers on Robinhood Chain, each round's ETH total and holder count, and each receipt's ZEC total. Because balances are public, anyone can *estimate* a holder's share of a round. The ZEC payment itself stays private.
- **Custody:** the payout desk receives each round's ETH and holds it until the ZEC is paid, and it can read registered addresses. It is operated by Stockpot. Rounds, allocation roots and receipts are on-chain so the desk's work can be checked against the published totals. Each holder's leaf (holder, weight, total weight, salt) can be given to them to check against the root.
- **Price:** ZEC amounts use the ETH/ZEC rate at payment time (`PRICE_SOURCE=fixed` or `coingecko`). The desk keeps a ZEC float and rebalances off-chain.
- **Desk changes** are delayed: `proposePayoutDesk` → wait 2 days → `applyPayoutDesk`.
- **Keeper:** it submits a commitment and a holder count. It can't change the pot amount or send the pot anywhere but the configured desk, and it can run at most one round per pot per 55 minutes.

## Layout

```
contracts/   Foundry: StockpotLaunchpad, StockpotVault (rounds settle to the ZEC desk),
             ShieldedAddressRegistry, StockpotToken, TeamVesting, UniswapV2Graduator; tests; deploy scripts
keeper/      TypeScript: ranks holders, settles rounds, pays shielded ZEC through a Zcash wallet's RPC,
             posts receipts, keeps the private ledger
web/         Next.js app: landing, launch, token pages, /rewards (shielded address)
abi/         ABIs exported from contracts/out (pnpm abi) + shielded.ts (address checks, browser sealing)
scripts/     e2e-local.sh, seed-local.sh
```

**Curve.** Constant product on virtual reserves (defaults: 1.5 ETH × 1.073B tokens). 800M tokens sell on the curve, minus any team allocation. 200M are reserved for DEX liquidity. With the defaults about 4.4 ETH graduates a token. Change `VIRTUAL_ETH` at deploy to scale this.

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

The end-to-end script starts anvil and a **mock** Zcash wallet RPC, which records payments and sends nothing. It deploys the contracts, launches a token and trades from three wallets. One holder registers a sealed shielded address, then the script advances an hour, lets a sniper buy, and runs the keeper once. It checks that:

- the whole pot settled to the desk;
- the registered loyal holder got exactly one shielded payment;
- the unregistered holder is still owed;
- the sniper got nothing;
- the ZEC receipt is on-chain.

To click around the app with demo data:

```bash
anvil
```

```bash
cd stockpot && ./scripts/seed-local.sh > web/.env.local && pnpm dev
```

Open http://localhost:3100 with a wallet on chain 31337 at http://127.0.0.1:8545.

## Verified in this build

- `forge test`: 20 tests. They cover:
  - curve solvency (fuzz) and graduation;
  - rounds settling to the desk, guards (top 100 only, empty pot, interval) and a desk that rejects ETH;
  - ZEC receipts, including late batches;
  - the desk-change delay;
  - registry key and ciphertext rules.
- Keeper `vitest`: 13 tests. They cover ranking, plus:
  - shielded-address validation (bech32/bech32m checksums; transparent, testnet and typo'd addresses refused);
  - browser-sealing round trip, which is bound to the holder's wallet;
  - allocation split and Merkle proofs;
  - zatoshi conversion.
- Web `vitest`: 5 tests. `next build` passes.
- `scripts/e2e-local.sh`: passes.

## Before mainnet (not done yet)

1. **Payout desk.** Run a Zcash wallet (zcashd or Zallet) holding a shielded-only ZEC float. Create the desk key with `pnpm --filter @stockpot/keeper desk-keygen` and keep `DESK_PRIVATE_KEYS` only on the desk host. Back up `ledger.json`.
2. **Legal review.** Paying holders from trading fees, and operating a desk that converts and sends ZEC, may be regulated (money transmission, securities, sanctions screening) in some jurisdictions. Get counsel before launch, and geofence if required.
3. **Audit** the contracts and the keeper. Run the keeper with a dedicated low-balance key.
4. **After graduation**, fees stop: the curve closes and the DEX pool has its own LP fee. A Uniswap v4 hook that charges the same fee on the pool and routes it to the vault would keep pots filling.
5. Use a multisig as `OWNER` (all contracts use two-step ownership transfer).

## Deploy

```bash
cd stockpot/contracts
OWNER=0x... KEEPER=0x... PROTOCOL_RECIPIENT=0x... PAYOUT_DESK=0x... DESK_ENCRYPTION_KEY=0x04... \
  forge script script/Deploy.s.sol --rpc-url $RPC_URL --broadcast --private-key $DEPLOYER_KEY
```

Then:

- **Web (live setup):** https://stockpott.xyz is served by GitHub Pages. `.github/workflows/stockpot-pages.yml` builds a static export (`STATIC_EXPORT=1`) on every push to the Stockpot branch and publishes it to the `gh-pages` branch, with a `CNAME` for stockpott.xyz. DNS (at Vercel) has four A records for GitHub Pages and `www` → `tobz0.github.io`. To use another host, set the following, then deploy `web/` to any Next.js host:
  - `NEXT_PUBLIC_CHAIN_ID` (4663 mainnet / 46630 testnet);
  - `NEXT_PUBLIC_RPC_URL`;
  - `NEXT_PUBLIC_LAUNCHPAD`, `NEXT_PUBLIC_VAULT` and `NEXT_PUBLIC_REGISTRY`.
- **Keeper / payout desk:** run `pnpm keeper` on a persistent host, configured from `keeper/.env.example`.
