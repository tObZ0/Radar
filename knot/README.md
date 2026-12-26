# KNOT

KNOT ties two Uniswap v4 pools together on Ink (chain id 57073). A share of every swap fee in the first pool buys the second token and is added as liquidity in the second pool, in the same transaction.

This folder is self-contained and does not depend on the rest of the repository.

## What is real and what is local

| | Status |
| --- | --- |
| KNOT contracts on Ink | **Not deployed.** The website says so until you configure addresses. |
| Uniswap v4 PoolManager on Ink | Real: `0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32`. Published in `@uniswap/sdk-core`, and Uniswap's PositionManager and StateView on Ink both point to it. |
| Contract tests | Run on a local PoolManager. One extra test runs the full flow on a fork of Ink against the real PoolManager. |
| `./dev.sh` | A local chain with its own PoolManager and two test tokens. The site labels it as local. |
| Website data | Always read from the contracts and their events. There is no sample data. |

The contracts have **not been audited**. Get a review before putting real money in them.

## Run it locally

Needs Node 22+ and [Foundry](https://getfoundry.sh).

```bash
cd knot
./dev.sh          # local chain, contracts, test tokens, website on http://localhost:5173
```

In your wallet, import the first default anvil account (anvil prints it when run on its own), and use the two token addresses suggested in the Create form. Restarting `dev.sh` starts a new, empty chain. If your wallet then reports a wrong nonce, clear its activity for the local network.

## Test

```bash
cd contracts && npm ci --ignore-scripts
forge test
INK_RPC_URL=https://rpc-gel.inkonchain.com forge test --match-contract InkFork   # fork of Ink

cd ../web && npm ci
npm test && npm run build
npm run e2e       # browser test of every page; needs ./dev.sh running in another terminal
```

`npm run e2e` may first need `npx playwright install chromium`.

## Deploy to Ink

```bash
cd contracts
export POOL_MANAGER=0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32
# Dry run
forge script script/Deploy.s.sol --rpc-url https://rpc-gel.inkonchain.com
# Real deployment, with a key saved by `cast wallet import deployer --interactive`
forge script script/Deploy.s.sol --rpc-url https://rpc-gel.inkonchain.com --account deployer --broadcast
```

The script prints `VITE_FACTORY`, `VITE_ROUTER` and `VITE_LENS`. Put them in `web/.env.local`, or in your host's build settings, then run `npm run build` and serve `web/dist` as a single-page app (`web/vercel.json` does this for Vercel). The variables are read at build time. After changing a contract, run `forge build` and then `npm run abi` in `web`.

## Host the website on Fly.io

Needs [flyctl](https://fly.io/docs/flyctl/install/).

```bash
cd knot/web
fly auth login
fly launch --copy-config --no-deploy   # creates the app; change the name if knot-ink is taken
fly deploy
```

After deploying the contracts, publish again with their addresses:

```bash
fly deploy --build-arg VITE_FACTORY=0x... --build-arg VITE_ROUTER=0x... --build-arg VITE_LENS=0x...
```

## How a knot works

- **Pool A** is ETH / token A and uses the knot's hook. **Pool B** is the standard ETH / token B pool, with no hook. If pool B already exists it is used as it is, otherwise it is opened. Both pools are against ETH, so one fee currency can buy the second token.
- **The fee share comes out of the fee, not on top of it.** With a 0.30% fee and a 20% share, pool A's liquidity providers get 0.24% and 0.06% crosses.
- **On each swap** the hook takes its share in ETH, buys token B in pool B, and adds all of it to pool B. Because that is only one token, it goes in the range just below pool B's current price, and becomes active as people buy token B.
- **Crossed liquidity is permanent.** The hook has no owner and no withdraw function. Trading fees it earns feed later crossings.
- **Pool B cannot block pool A.** If pool B is empty, or a crossing would move its sqrt price by more than 1%, the remaining ETH is held and retried on the next swap.
- **Fee share:** whole percents from 1% to 50%, fixed at creation.

| Contract | Role |
| --- | --- |
| `KnotFactory` | Checks the inputs, deploys one `KnotHook` per knot, opens the pools |
| `KnotHook` | Takes the fee share, buys, adds liquidity, emits `Crossed` or `FeeHeld` |
| `KnotRouter` | Swaps, quotes, and full-range liquidity for the website |
| `KnotLens` | Read-only view of everything about a knot |

Each event stores the block of the one before it. The site follows that chain to load history, because Ink's public RPC only allows log queries over 1,000 blocks.

## Known limits

- Crossings have a price impact cap but no oracle, so someone could trade around one to capture part of it. Each crossing is small, which limits the gain. A large held balance is the case to watch.
- A swap for an exact ETH amount must fill completely. If a price limit would cut it short, it reverts.
- Tokens that charge a fee on transfer, or change balances on their own, are not supported.
- Uniswap governance can turn on a v4 protocol fee, which would be added to the swap fee.
- Wallets connect through the browser (extensions and in-app browsers). There is no WalletConnect QR code, which needs a project id.

## Website

| Page | What it does |
| --- | --- |
| `/` | Landing page, with a fee calculator and the latest knots |
| `/knots`, `/knots/:address` | All knots, and one knot with its pools, history and liquidity |
| `/create`, `/swap`, `/positions` | Create a knot, trade, and see your own liquidity |
| `/how-it-works`, `/faq`, `/contracts` | Explanation, questions and risks, contract addresses |

## Design

Soft and friendly, with two rope colors. Orange is always pool A and the part of a fee that stays. Teal is always pool B and the part that crosses. Headlines use Fredoka and text uses Nunito, both served with the site. Colors, fonts and all other styling are at the top of and in `web/src/styles.css`.

The logo is a reef knot tied from the two strands. `brand/make-logo.py` draws it, including a one-color version and a tighter version for the browser tab.
