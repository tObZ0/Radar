# Testing

All results below were produced in this repository on 2026-12-01.

## Contracts: `cd contracts && forge test` → **18 passed, 0 failed**

`test/Launchpad.t.sol` generates **real Semaphore v4 proofs** via FFI (`sdk/scripts/zk-cli.ts`, official depth-20 artifacts) and verifies them with the real `SemaphoreVerifier`:
end-to-end launch (custody, balances, fee, nonce), nullifier reuse, proof bound to different params (fee raised) → `InvalidProof`, wrong identity signature, non-bound relayer, proof for another pool, direct pool spend, deposit validation, root history window, config bounds, release only after lock, early exit slashing plus holder compensation, early exit after unlock, unexpected HYPE.
`test/LaunchPair.t.sol`: fuzzed `k` never decreases and reserves stay backed, donations don't move the price, slippage and deadline, pro-rata removal.

## SDK: `cd sdk && pnpm test` → **4 passed**

Note encoding round-trip and rejection, the **nullifier computed locally equals the circuit's**, and the EIP-712 digest changes with every parameter.

## Relayer integration on an Elysium mainnet fork: `cd relayer && DATABASE_URL=… pnpm test` → **6 passed**

Requires anvil forking `rpc.elysium.kinetiq.xyz` and `contracts/deployments/99901.local.json`. Covers deposit, fee-too-low → 402, a relayed launch with a real proof, **the privacy assertion** (the funder address appears in neither the tx input nor any log; the identity has nonce 0 and balance 0), replay → `NullifierAlreadySpent`, release blocked before unlock, then release paying the payout.

## Browser E2E: `cd web && node e2e/private-launch.e2e.mjs [shotsDir]` → **PASSED**

Runs Playwright Chromium against `next start` + relayer + fork, with an injected EIP-6963 wallet: create vault → generate and back up the note → deposit → others deposit → create a launch (in-browser proof ~5 s) → public page (asserts the funding wallet is absent) → buy on the pair → visit all pages → mobile at 390 px with no horizontal overflow → no uncaught page errors. Screenshots are in `docs/screenshots/`.

Bugs found and fixed through these runs: missing pool error decoding in the relayer; a wallet connection lost on navigation (added silent reconnect); a swap deadline using the local clock instead of chain time; an unhandled clipboard rejection; a nullifier helper that wasn't hashing the scope.

## Not done

* Deployment to Elysium **mainnet** (no funded key available here).
* Independent security audit.
* Load testing of the relayer.
