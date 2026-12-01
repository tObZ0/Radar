# Nocturne: private token launches on Elysium

Developers fund a launch through a zero-knowledge **shielded pool**, deploy through an independent **relayer**, and lock a **developer bond** that the contracts enforce because they custody the collateral. Buyers see every commitment. The primary wallet behind a launch never appears as its deployer or payer.

| Doc | Contents |
| --- | --- |
| [docs/RESEARCH.md](docs/RESEARCH.md) | Phase 1: Elysium infrastructure and privacy-feasibility findings |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Protocol design, contracts, authorization flow, bond mechanism |
| [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) | What observers learn, trust assumptions, deanonymization vectors |
| [docs/TESTING.md](docs/TESTING.md) | Test suites, how to run them, latest results |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deploying to Elysium mainnet, running relayer and web app |

## Layout

```
contracts/   Foundry: ShieldedPool, Launchpad, LaunchDeployer, LaunchToken, LaunchPair (+ tests, deploy script)
sdk/         TypeScript: chain config, notes, EIP-712 types, proof generation, ABIs, pool tree reader
relayer/     Node HTTP relayer: validate → simulate → price → submit → track (Postgres job store)
web/         Next.js 15 + Tailwind app: 10 pages, EIP-6963 wallets, in-browser proving, encrypted vault
docs/        Research, architecture, threat model, testing, deployment, screenshots
```

## Quick start (local fork of Elysium mainnet)

```bash
pnpm install
anvil --fork-url https://rpc.elysium.kinetiq.xyz &                     # chain id stays 99901
cd contracts && DEPLOYMENT_SUFFIX=.local forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 \
  --broadcast --private-key <funded fork key> \
  --libraries poseidon-solidity/PoseidonT3.sol:PoseidonT3:0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93
cd ../relayer && RELAYER_PRIVATE_KEY=<key> DEPLOYMENT_FILE=../contracts/deployments/99901.local.json \
  RPC_URL=http://127.0.0.1:8545 DATABASE_URL=postgres://… pnpm start
cd ../web && cp .env.example .env.local   # set NEXT_PUBLIC_DEPLOYMENT to the deployment JSON
pnpm build && pnpm start                  # http://localhost:3100
```

Don't use anvil's well-known default keys on an Elysium fork. On mainnet those addresses carry EIP-7702 sweeper delegations that forward any HYPE they receive (found during testing).

## Status

| Area | State |
| --- | --- |
| Contracts | Implemented. 18 Foundry tests pass, using real Semaphore proofs. **Not audited.** |
| Fork deployment | Deployed and exercised on an anvil fork of Elysium mainnet (real chain state, canonical PoseidonT3) |
| Mainnet deployment | **Live on Elysium mainnet** (2026-12-01, block 14,740,623). Addresses below. Unaudited: treat as beta |
| Relayer | Implemented. Fork e2e passes (6 tests) with Postgres |
| Web app | Implemented. Production build passes. Browser e2e passes the full flow on the fork |
| Explorer links | Off by default: no official Elysium mainnet explorer URL could be verified |

## Elysium mainnet addresses (chain 99901)

| Contract | Address |
| --- | --- |
| Launchpad | `0xfDb02c5B363E07bCa5e920446DFd2872B4e4FD66` |
| ShieldedPool 1 HYPE | `0xBf981953dA5c10Abb200df74Ae9475717af68fBa` |
| ShieldedPool 10 HYPE | `0xe8DAE15f1a4113fEF90e9208292737301cBE9C13` |
| ShieldedPool 100 HYPE | `0x927f88db946Fba994152446B2A65F74fbaf10A92` |
| LaunchDeployer | `0xfaFc72E7fD3bc9A88Fc73971D8c67A2c9A8CfB5c` |
| SemaphoreVerifier | `0x9508cc1227E7360924B93b2E640D4BA3e4Df9ebE` |
| PoseidonT3 (canonical, pre-existing) | `0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93` |

Machine-readable: [`contracts/deployments/99901.json`](contracts/deployments/99901.json). No contract has an owner or admin; the deployer address has no special rights.
