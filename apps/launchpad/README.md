# Aetherpad — Elysium Token Launchpad

Independent token launchpad for the Elysium network (Kinetiq's HyperEVM-settled L2, HYPE gas).

```
apps/launchpad                  Next.js 15 · TypeScript · Tailwind 4 · wagmi/viem · Recharts
packages/launchpad-contracts    Solidity 0.8.24 · OpenZeppelin 5 · Hardhat
```

## Live deployment — Elysium mainnet (guarded, UNAUDITED)

| | |
|---|---|
| Website | https://aetherpad-launchpad.vercel.app |
| LaunchFactory | `0xB75cF9d612029E410bbd1BE31B7F184029f69bA5` |
| CommunityIndex (Elysium Index) | `0x4cd99D9D287c947B9f9584B7E45AcA68CB62b1b2` |
| AssetRegistry | `0x415603C0411Adb2af5909972AD6CD4265EdE6B25` |
| TokenVesting | `0xf621A8259C530A5f6292730eE43331d11a456672` |
| LiquidityLocker | `0x22091BD01c1E7f80951B3271a97003b3AE000b46` |
| Owner / fee recipient | `0x7da7A775B626E719870e0cb16d53aeaE8497e24a` |

Full record: `packages/launchpad-contracts/deployments/elysium-mainnet.json`. Per-sale hard-cap limits: 250 HYPE · 50,000 KNTQ · 250 kHYPE · 10,000 USDC. Fee 2%, no creation fee, no DEX router (liquidity legs are locked). Elysium Index slice: 1% of each launch's supply. The original factory `0xb5Fcf300…530D` (0 launches) is superseded.

## Run

```bash
pnpm install
pnpm --filter @elysium-launchpad/contracts test      # 15 contract tests
pnpm --filter @elysium-launchpad/web dev             # http://localhost:3100
```

Without contract addresses the app runs in **demo mode**: every sample figure is tagged `DEMO DATA` and contributions are disabled.

## Go live on Elysium testnet

```bash
cd packages/launchpad-contracts
DEPLOYER_PRIVATE_KEY=0x... pnpm deploy:elysium-testnet
```

Copy the printed `NEXT_PUBLIC_LAUNCH_FACTORY` / `NEXT_PUBLIC_ASSET_REGISTRY` into `apps/launchpad/.env.local` (see `.env.example`).
After contract changes, run `pnpm --filter @elysium-launchpad/web abi` to regenerate `src/lib/abi.ts`.

## Network facts

| | |
|---|---|
| Elysium mainnet | chain id 99901 (verified via `eth_chainId`), RPC `https://rpc.elysium.kinetiq.xyz`, explorer `elysium.kinetiq.xyz/explorer`, HYPE gas, settles to HyperEVM (999) |
| Elysium testnet | chain id 99801, RPC `https://testnet-rpc.elysium.kinetiq.xyz`, settles to HyperEVM testnet (998) |

Use a dedicated RPC provider (`NEXT_PUBLIC_ELYSIUM_RPC`) for production traffic.

## Mainnet rehearsal (replaces testnet)

```bash
pnpm --filter @elysium-launchpad/contracts rehearse:mainnet
```

Forks Elysium mainnet locally and runs the whole lifecycle against real state: deploy, KNTQ re-verified via the canonical gateway, ownership to a multisig, HYPE- and KNTQ-quoted launches, a real KNTQ holder contributing, guardian pause, finalize, claims, creator/fee withdrawals, liquidity lock, a failed sale refund, and KNTQ staking. Nothing is broadcast.

## Guarded launch (no audit yet)

Mainnet deploy accepts an explicit unaudited acknowledgement instead of an audit, but then **requires per-asset hard-cap ceilings** (enforced on-chain by `LaunchFactory.maxHardCap`). The UI shows "Unaudited" on the home page, every participate panel, the create review, the footer and the risk disclosures until `NEXT_PUBLIC_AUDIT_REPORT_URL` is set. Never claim an audit that did not happen.

```bash
cd packages/launchpad-contracts
# 1. Dry run on a mainnet fork (free, nothing broadcast). Same env as step 2, no key needed:
OWNER=0xYourMultisig CONFIRM_MAINNET=99901 UNAUDITED_ACK="I accept the risk of deploying unaudited contracts" \
ENABLE_QUOTES=KNTQ,kHYPE,USDC MAX_HARDCAP_HYPE=250 MAX_HARDCAP_KNTQ=50000 MAX_HARDCAP_KHYPE=250 MAX_HARDCAP_USDC=10000 \
pnpm dryrun:mainnet
# 2. Real deploy: identical, plus your funded key, and deploy:elysium instead of dryrun:mainnet
DEPLOYER_PRIVATE_KEY=0x... <same vars> pnpm deploy:elysium
```

Additional assurance done in lieu of an audit: internal review + fixes, Slither static analysis (triaged), 200-scenario randomized invariant tests, and a full mainnet-fork rehearsal.

## Mainnet deployment (audited)

The app targets mainnet with `NEXT_PUBLIC_LAUNCH_NETWORK=mainnet`. The deploy script refuses mainnet unless all of these hold:

```bash
cd packages/launchpad-contracts
DEPLOYER_PRIVATE_KEY=0x...            \
OWNER=0xYourMultisig                  \  # factory + registry ownership moves here
AUDIT_REPORT_URL=https://...          \  # independent audit of these contracts
AUDITED_COMMIT=$(git rev-parse HEAD)  \  # must equal HEAD, contracts dir clean
CONFIRM_MAINNET=99901                 \
pnpm deploy:elysium
```

Checklist before flipping the app to mainnet: audit fixes merged, testnet deploy exercised end-to-end, multisig owner (not an EOA), fee recipient set via `setConfig`, DEX router verified (or accept locked-legs mode), monitoring on `LaunchCreated` / `Finalized`.

## Verified Elysium mainnet addresses

Checked on-chain via the L2GatewayRouter `0x61EbbC3A29f1970aF2Ce862bA9c5364832E14d17` (`calculateL2TokenAddress` + token `l1Address()`):

| Asset | Elysium | HyperEVM origin |
|---|---|---|
| WHYPE | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` | — |
| KNTQ | `0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0` | `0x000000000000780555bD0BCA3791f89f9542c2d6` |
| kHYPE | `0x248888D396A546A69A188f3Deb476964e581E9d0` | `0xfD739d4e423301CE9385c1fb8850539D657C296D` |
| USDC (bridged) | `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` | `0xb88339CB7199b77E23DB6E890353E22632Ba630f` |

No UniswapV2-compatible router is verified on Elysium; sales lock both liquidity legs until one is configured.
All contracts were executed against both Elysium RPCs via `eth_estimateGas` (no transactions sent) — every deployment succeeds.

## Internal security review (not a substitute for an independent audit)

Fixed: finalize DoS from LP-reserve rounding; push-payment DoS (creator / fee now pull-based); pre-seeded or donated pair manipulation and router failure (fallback to locked legs); fee-on-transfer quote tokens; zero-token dust contributions; implementation initialization. Each has a regression test.

Trust assumptions to review in audit: factory owner (multisig) can pause sales and the factory, set fees ≤5% and the router for *future* sales (existing sales snapshot router/fee); creator can cancel before finalize (everyone refunds).

## Contracts

| Contract | Role |
|---|---|
| `LaunchFactory` | Deploys token + sale clone atomically; vests creator allocation, sends treasury/community; fee config (≤5%), global pause |
| `LaunchSale` | Contributions (native or ERC20), per-wallet min/max, Merkle whitelist, permissionless finalize, TGE + linear claims, refunds, guardian pause, creator cancel |
| `AssetRegistry` | On-chain allow-list of quote assets (only HYPE enabled at deploy) |
| `LiquidityLocker` | Time-locks LP tokens — or both liquidity legs when no DEX router is verified |
| `TokenVesting` | Cliff + linear vesting |
| `StakingPool` | Reward-rate staking; the UI shows APR only when derivable from on-chain state |

**Unaudited. Do not deploy to mainnet before an independent audit.**

## Multi-asset quote pairs

`src/lib/assets.ts` tracks each candidate quote asset (HYPE, kHYPE, KNTQ, USDC, tokenized NVDA exposure) with deployment / liquidity / bridge / permission checks. Only `verified` assets with an Elysium address are selectable; the contract additionally enforces `AssetRegistry.isEnabled`. To add an asset: verify it, set its address + status, and call `AssetRegistry.setAsset`.

## Roadmap

- [x] Network research, design system, all pages, wallet + network handling
- [x] Factory / sale / vesting / locker / staking contracts with tests
- [ ] Verify a UniswapV2-compatible router on Elysium → `LaunchFactory.setConfig`
- [ ] Verify kHYPE / KNTQ addresses on Elysium → enable in registry
- [ ] Metadata service (logo, description, socials) + indexer for historical analytics
- [x] Mainnet network support (chain 99901) in app + gated deploy script
- [x] Verified bridged KNTQ / kHYPE / USDC addresses; internal security review + fixes
- [x] Frontend deployed to Vercel (project `aetherpad-launchpad`, mainnet mode)
- [ ] Independent audit → mainnet deploy to multisig owner
