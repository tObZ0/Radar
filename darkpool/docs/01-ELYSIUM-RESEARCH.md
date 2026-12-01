# DARKPOOL: Phase 1, Elysium infrastructure research

Researched on 2026-12-01. Each fact has a confidence label:

- **[verified-onchain]**: checked by a live JSON-RPC call to `https://rpc.elysium.kinetiq.xyz` during this research.
- **[official-docs]**: stated in Kinetiq's docs at `elysium.kinetiq.xyz/docs`, fetched directly.
- **[third-party]**: from secondary sources only. Do not rely on it until it is verified.

## 1. Identity: which "Elysium"

Two unrelated chains are called "Elysium". DARKPOOL targets **Kinetiq's Elysium**, the Hyperliquid L2. It is **not** the Vulcan Forged chain (chain IDs 1338/1339), so the wallet and network config must hard-check chain ID 99901.

| Parameter | Value | Confidence |
| --- | --- | --- |
| Mainnet chain ID | **99901** (`0x1863d`) | [verified-onchain] `eth_chainId` |
| Testnet chain ID | 99801 | [official-docs] |
| Gas token | HYPE (native, 18 decimals), bridged 1:1 from HyperEVM | [official-docs] |
| Stack | Arbitrum Orbit (Nitro), **ArbOS 61**, operated with Conduit | [official-docs]; ArbOS version [verified-onchain]: `ArbSys.arbOSVersion()` = 116 = 55 + 61 |
| Settlement layer | HyperEVM (chain 999); testnet settles to HyperEVM testnet (998) | [official-docs] |
| Block time | 100 ms real canonical blocks, ≈300 ms perceived receipt | [official-docs] |
| Block gas limit | 32,000,000; execution target 300 Mgas/s | [official-docs] |
| Minimum base fee | 0.5 gwei mainnet / 0.1 gwei testnet. Live `eth_gasPrice` = 0.5006 gwei | [official-docs] + [verified-onchain] |
| Mainnet launch | 2026-11-09. Latest block ≈ 14.8M at research time | [official-docs] + [verified-onchain] |
| DA | AnyTrust model, a **single** Conduit-run DA server, with full-data fallback to HyperEVM | [official-docs] |
| Withdrawals to HyperEVM | Optimistic, challenge period ≈ 24 h | [official-docs] |
| Finality | `finalized` can trail `latest` by ≈15 min (batch posting interval) | [official-docs] |

### RPC and explorer

| Endpoint | Mainnet | Testnet | Notes |
| --- | --- | --- | --- |
| Public RPC | `https://rpc.elysium.kinetiq.xyz` | `https://testnet-rpc.elysium.kinetiq.xyz` | Shared and rate-limited. Mainnet [verified-onchain] |
| Alchemy (recommended) | `https://elysium-mainnet.g.alchemy.com/v2/{KEY}` (+ `wss://`) | `elysium-testnet…` | Needs an API key: **external dependency** |
| Explorer | `https://elysium.kinetiq.xyz/explorer` | `/testnet-explorer` | [official-docs] |

### EVM feature support (probed with `eth_call`)

| Feature | Result |
| --- | --- |
| PUSH0 (Shanghai) | ✅ works, so Solidity ≥0.8.20 default codegen is fine |
| TSTORE/TLOAD (EIP-1153) | ✅ works, so OZ `ReentrancyGuardTransient` is usable |
| Blob transactions | ❌ not supported [official-docs] (irrelevant to us) |
| RIP-7212 P-256 precompile at `0x100` | returned empty: **treat as unavailable** (it matters only for passkey wallets) |
| `txpool_content` | ❌ method not available. There is **no public mempool** to inspect |
| `eth_sendRawTransactionConditional` | method exists (Arbitrum conditional tx) |

## 2. Canonical contracts

From the official contract-addresses page (last updated 2026-11-09). Bytecode presence and metadata were confirmed on-chain:

| Contract | Address | On-chain check |
| --- | --- | --- |
| WHYPE | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` | symbol `WHYPE`, 18 dec, supply ≈ 78,868 |
| USDC | `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` | symbol `USDC`, 6 dec, supply ≈ 6,481,381 |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` | code present |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | code present |
| CreateX / Arachnid CREATE2 | `0xba5Ed099…ba5Ed` / `0x4e59b448…956C` | listed |
| Safe 1.3.0 L2 singleton | `0x3E5c63644E683549055b9Be8653de26E0B4CD36E` | listed. Relevant for ERC-1271 signers |
| Gateway router (bridge) | `0x61EbbC3A29f1970aF2Ce862bA9c5364832E14d17` | listed |

The docs warn that **look-alike WHYPE/USDC tokens exist**. DARKPOOL uses a hard-coded token allowlist and never "search by symbol".

## 3. DEX liquidity

| Venue | Status | Evidence |
| --- | --- | --- |
| Uniswap v2 | Factory `0xBbBcC628…5Df2`, Router02 `0xE783DE89…EbAd` are listed on Uniswap's v2 deployments page. **Code present** [verified-onchain]; 94 pairs. | The canonical **WHYPE/USDC v2 pair (`0x10f964b6…154a`) is effectively empty**: reserves of 1 wei USDC / ≈1e9 wei WHYPE. It cannot serve as a price source. |
| Uniswap Universal Router | Two candidate addresses (`0x1B341FDD…3C1a`, `0xA13f7611…4b45`) have code, but the Uniswap PRs that record them are **unmerged and disagree** | [third-party]. **Do not integrate** until `deployments/json/99901.json` is merged upstream |
| Uniswap v3 / v4 | Reported as launched (2026-11-11) but **no official address found** | [third-party] |
| Nest, Dawn, Ramses, Metric, Aero | Named as Elysium DEXes in the ecosystem pages and news | Addresses not verified |
| 0x Swap API, KyberSwap, Enso | Announced or claimed | Not verified. These are external API dependencies |
| **HyperCore market-data precompile** | Live HyperCore orderbooks and prices readable by contracts for call gas, at ≈70 ms granularity with ≈150–350 ms freshness. **Sequencer-attested, not proven** | [official-docs]: ships in an ArbOS upgrade "about four weeks after mainnet" (≈early Dec 2026). **Not live yet; address unpublished** |
| `ElysiumCoreWriter` predeploy | Lets contracts place orders on HyperCore books | Same upgrade, not live yet |
| "Cloak" | Listed in the ecosystem as a "privacy layer for Elysium… private trading" | No technical docs found. Treat it as a possible competitor or integration to investigate. Nothing is assumed |

**Conclusion.** Existing Elysium AMM liquidity is either unverified (v3/v4/native DEXes) or empty (canonical v2 pair). DARKPOOL therefore needs a **dedicated settlement contract that does peer-to-peer matched settlement with no router dependency**. Any lit-market fallback (routing unmatched remainder to an AMM) is optional, off by default, and built only against addresses verified from official deployment lists. The **HyperCore precompile is the right reference price** for midpoint execution once it ships. Until then, the reference is read from Hyperliquid's public info API off-chain and is labelled as such.

## 4. Ordering, mempool and MEV on Elysium

From the official docs, "Blocks, fees, and ordering" and "Security and data availability":

- **Single sequencer** (Conduit) with **neutral priority-fee ordering within each 100 ms block** and no privileged lanes.
- **No public mempool.** Transactions go straight to the sequencer, and `txpool_*` is disabled. Third-party searchers therefore **cannot see pending transactions** the way they can on Ethereum L1. They see transactions only after sequencing, through the feed or blocks.
- **The sequencer operator can see every transaction before inclusion.** It is the residual MEV and front-running actor and a trust assumption.
- Forced inclusion through the HyperEVM delayed inbox is available if the sequencer censors.
- On the roadmap: "MEV telemetry and native **Timeboost**" (an express-lane auction). When Timeboost ships, a paying express-lane holder gets a short time advantage on ordering. That matters for **backrunning** AMM trades, but not for DARKPOOL settlements, which execute at prices both parties signed.
- **There is no encrypted mempool or private relay product on Elysium.** "Private relaying" here reduces to *who submits the transaction* (the DARKPOOL relayer, not the user), not to hiding it from the sequencer.

## 5. Privacy-preserving trading: what exists, and what is feasible here

| Approach | Example systems | What it hides | Trust | Latency / cost | Complexity | Feasible on Elysium now? |
| --- | --- | --- | --- | --- | --- | --- |
| **On-chain commit–reveal** | Sealed-bid auctions, Shutter-style batch reveals | Order until the reveal phase | Trustless | 2 tx per order, plus reveal-delay latency | Low | Yes, but **every order, including unfilled ones, becomes public at reveal**. That fails the core requirement. Useful only for anti-front-running |
| **Threshold-encrypted mempool** | Shutter, Ferveo | Tx contents until ordering is fixed | t-of-n keyper committee | Adds about one block | High; needs sequencer integration | ❌ Elysium's sequencer has no such integration |
| **MPC matching** | Renegade (2-party MPC + collaborative SNARKs), 3-party honest-majority secret-sharing | Orders from any single operator | Non-collusion of k independent operators | Comparisons are 10–1000× slower; fine for small books | Very high | Only with **independent operator nodes**: external infrastructure we do not have yet |
| **FHE matching** | Zama fhEVM / coprocessors, Fhenix | Orders from everyone, including the operator | Threshold decryption committee | Seconds per comparison; expensive | Very high | ❌ No FHE coprocessor serves Elysium |
| **ZK shielded balances** | Railgun, Penumbra-style notes | **Wallet ↔ trade linkage and balances** | Trustless (with a trusted setup if Groth16) | Proof seconds client-side; ≈250–400k gas verify | High | Technically yes: bn254 precompiles exist on Arbitrum. A large build, and compliance-sensitive |
| **TEE matching** | Flashbots SUAVE/BuilderNet (TDX), Phala, Oasis ROFL, AWS Nitro Enclaves | Orders from the operator, the DB and the network | Hardware vendor plus attestation chain; side-channel risk | Native speed | Medium | Yes. The enclave runs off-chain; the chain only verifies a registered matcher key |

**Encrypting orders alone does not give private matching.** Whoever holds the decryption key sees every order. The privacy guarantee is exactly "who holds the matcher key, and what constrains them". DARKPOOL's design is built around making that explicit and bounded (see `02-ARCHITECTURE.md`).

## 6. Open items to verify before mainnet

1. Confirm the Universal Router and v3/v4 addresses once Uniswap merges `99901.json`, but only if the lit fallback is enabled.
2. The HyperCore precompile address and ABI once the ArbOS upgrade ships.
3. Alchemy or dRPC mainnet endpoint for production (an API key is needed).
4. What "Cloak" is, and whether it overlaps or integrates.
5. Timeboost activation date and parameters.
6. Explorer API compatibility (Blockscout-style or not) for history backfill.

## Sources

- Kinetiq Elysium docs: [What is Elysium](https://elysium.kinetiq.xyz/docs/what-is-elysium), [Connecting](https://elysium.kinetiq.xyz/docs/connecting-to-elysium), [Building](https://elysium.kinetiq.xyz/docs/building-on-elysium), [Blocks, fees, ordering](https://elysium.kinetiq.xyz/docs/blocks-fees-and-ordering), [Security & DA](https://elysium.kinetiq.xyz/docs/security-and-data-availability), [HyperCore market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data), [Contract addresses](https://elysium.kinetiq.xyz/docs/contract-addresses)
- Uniswap: [v2 deployments](https://developers.uniswap.org/docs/protocols/v2/deployments), [universal-router PR #534](https://github.com/Uniswap/universal-router/pull/534), [sdks PR #782](https://github.com/Uniswap/sdks/pull/782)
- Secondary: [QuickNode Elysium guide](https://www.quicknode.com/guides/hyperliquid/what-is-elysium), [Dwellir](https://www.dwellir.com/networks/elysium), [Bankless launch news](https://www.bankless.com/read/news/kinetiqs-elysium-l2-sets-nov-9-mainnet-launch), [Bitquery Elysium docs](https://docs.bitquery.io/docs/blockchain/elysium/), [Stellar: dark pools with MPC, FHE and TEEs compared](https://stellar.org/blog/developers/building-a-dark-pool-on-stellar-mpc-fhe-and-tees-compared)
