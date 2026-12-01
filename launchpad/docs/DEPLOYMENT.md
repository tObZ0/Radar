# Deployment

## 1. Contracts → Elysium mainnet

```bash
cd contracts
pnpm install            # from launchpad/
forge build
forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast \
  --private-key $DEPLOYER_KEY \
  --libraries poseidon-solidity/PoseidonT3.sol:PoseidonT3:0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93
```

This deploys the SemaphoreVerifier, three pools (1/10/100 HYPE), the LaunchDeployer and the Launchpad (min bond 10%, min liquidity 25%, lock 7–365 days; override the lock with `MIN_LOCK_SECONDS` / `MAX_LOCK_SECONDS`). It writes `deployments/99901.json`. There are no admin keys afterwards. Cost is roughly 10M gas (≈0.005 HYPE at 0.5 gwei).

Before production: get an independent audit, then verify the source on whichever explorer Elysium officially supports.

## 2. Relayer

```
RELAYER_PRIVATE_KEY=0x…        # dedicated hot key, funded with HYPE for gas
DEPLOYMENT_FILE=../contracts/deployments/99901.json
RPC_URL=https://rpc.elysium.kinetiq.xyz
DATABASE_URL=postgres://…       # optional; in-memory if unset
PORT=8787  FEE_MARGIN_BPS=2000  MIN_FEE_WEI=1000000000000000  CORS_ORIGIN=https://your.app
pnpm --filter @nocturne/relayer start
```

Run it behind a reverse proxy that does **not** log client IPs. Refuses to start on a chain ID mismatch.

## 3. Web app

```
NEXT_PUBLIC_RPC_URL=https://rpc.elysium.kinetiq.xyz
NEXT_PUBLIC_RELAYER_URL=https://relayer.your.app
NEXT_PUBLIC_DEPLOYMENT=<contents of deployments/99901.json on one line>
NEXT_PUBLIC_EXPLORER_URL=        # optional
pnpm --filter @nocturne/web build && pnpm --filter @nocturne/web start
```

`prebuild` copies the Semaphore depth-20 artifacts into `public/zk`, so proving never contacts a third-party CDN. Security headers (no-referrer, nosniff, frame deny) are set in `next.config.mjs`.
