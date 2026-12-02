# Aetherpad — Elysium Token Launchpad

Independent token launchpad for the Elysium network (Kinetiq's HyperEVM-settled L2, HYPE gas).

```
apps/launchpad                  Next.js 15 · TypeScript · Tailwind 4 · wagmi/viem · Recharts
packages/launchpad-contracts    Solidity 0.8.24 · OpenZeppelin 5 · Hardhat
```

## Run

```bash
pnpm install
pnpm --filter @elysium-launchpad/contracts test      # 8 contract tests
pnpm --filter @elysium-launchpad/web dev             # http://localhost:3100
```

Without contract addresses the app runs in **demo mode**: every sample figure is tagged `DEMO DATA` and contributions are disabled.

## Go live on Elysium testnet

```bash
cd packages/launchpad-contracts
DEPLOYER_PRIVATE_KEY=0x... pnpm deploy:elysium-testnet   # refuses any other network
```

Copy the printed `NEXT_PUBLIC_LAUNCH_FACTORY` / `NEXT_PUBLIC_ASSET_REGISTRY` into `apps/launchpad/.env.local` (see `.env.example`).
After contract changes, run `pnpm --filter @elysium-launchpad/web abi` to regenerate `src/lib/abi.ts`.

## Network facts (verify before relying on them)

| | |
|---|---|
| Elysium testnet | chain id 99801, RPC `https://testnet-rpc.elysium.kinetiq.xyz`, HYPE gas, settles to HyperEVM testnet (998) |
| Elysium mainnet | chain id / RPC not officially published → disabled in the app and deploy script |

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
- [ ] Independent audit → mainnet once chain params are published
