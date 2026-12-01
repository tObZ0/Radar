# Phase 1: Elysium infrastructure and privacy feasibility

Researched 2026-12-01 from this environment, with live RPC calls where possible.

## Network (verified live)

| Item | Finding | How verified |
| --- | --- | --- |
| Chain ID | 99901 (`0x1863d`) | `eth_chainId` on `https://rpc.elysium.kinetiq.xyz` |
| Stack | Arbitrum Nitro (`web3_clientVersion` = `nitro/vlocal…`), blocks carry `l1BlockNumber` (settles to HyperEVM, chain 999) | RPC |
| Gas token | HYPE (18 decimals). Base fee ≈ 0.5 gwei at the time of research | `eth_gasPrice` |
| RPC | `rpc.elysium.kinetiq.xyz` (Kinetiq, reachable). Third-party providers listed by search: QuickNode, Alchemy, Chainstack, dRPC, Bitquery. Community RPCs (boxa.club, elyscan.live) are unverified | live call / web search |
| Explorer | **No official mainnet explorer URL could be verified.** `elysium.kinetiq.xyz` sits behind a bot checkpoint, and search results only show a testnet explorer | — |
| Name collision | viem's `elysiumTestnet` preset is an unrelated Vulcan Forged chain (1338/1339). This project defines its own chain object | search |

## Canonical contracts present on Elysium (`eth_getCode` ≠ `0x`)

| Contract | Address | Used |
| --- | --- | --- |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` | yes, for app reads |
| Deterministic CREATE2 deployer | `0x4e59b44847b379578588920cA78FbF26c0B4956C` | no |
| PoseidonT3 (poseidon-solidity) | `0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93` | **yes, linked by ShieldedPool's LeanIMT** |
| ERC-5564 Announcer | `0x55649E01B5Df198D18D95b5cc5051630cfD45564` | no (see below) |
| ERC-6538 Registry | `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` | no (see below) |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | no |
| Semaphore v4 (`0x8A1fd199…`) | **not deployed** | we deploy our own SemaphoreVerifier |

DEXes: third-party coverage says most Elysium DEX volume runs on Uniswap-v4-style pools. No factory or PoolManager address could be verified from an official source. The bond mechanism needs custody of LP positions anyway, so the protocol ships its own minimal constant-product pair (see ARCHITECTURE.md) instead of depending on an unverified external DEX.

## Privacy primitives: feasibility

| Option | Verdict |
| --- | --- |
| Relayer alone | **Insufficient.** It hides the deployer, but funding the relayer or the deployment from your wallet links them, and amounts and timing still correlate. |
| ERC-5564 / ERC-6538 stealth addresses | **Insufficient on their own.** They hide the *recipient* of funds, not the *source*. The developer's wallet would still pay. Useful later for payout addresses. |
| Custom circom circuit + own trusted setup | Rejected. It would mean writing new cryptography and running a new ceremony. The circom binary was also not installable in this sandbox. |
| **Semaphore v4** (PSE): Groth16 membership + nullifier + bound message, public multi-party trusted setup, audited Solidity verifier | **Chosen.** It provides exactly the needed primitive: prove "I own one unspent deposit" with a one-time nullifier, and bind the proof to an arbitrary message (our EIP-712 launch digest). Artifacts ship on npm (`@zk-kit/semaphore-artifacts`), so no CDN is needed. Proof generation was measured at a few seconds in headless Chromium. |
| Privacy pools with association sets / compliance | Future work. Could be layered on by restricting which roots are accepted. |

Conclusion: the private-deployment mechanism is achievable on Elysium with established components. Elysium is EVM-equivalent: the BN254 pairing precompiles verify Groth16 proofs (Semaphore proofs verify on the fork), and PoseidonT3 is already deployed.
