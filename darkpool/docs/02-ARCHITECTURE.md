# DARKPOOL: Phase 2 architecture (proposal for approval)

> **Trade privately. Settle transparently.**
>
> Status: **APPROVED and implemented** (2026-12-01). Changes made during implementation, with the reasons for each, are listed in [`03-IMPLEMENTATION.md`](03-IMPLEMENTATION.md) §1.

---

## 0. Design in one paragraph

A trader deposits into the **DARKPOOL Vault** on Elysium. To trade, the trader signs an **EIP-712 order** in the wallet and encrypts it client-side with **HPKE (RFC 9180)** to the **matcher's public key, which the client reads from the on-chain `MatcherRegistry`**. Nothing about the order reaches the chain or any public API. The ciphertext goes to an intake API that cannot decrypt it. The **Sealed Matcher**, an isolated process designed to run inside an attested TEE, decrypts orders and runs **frequent batch auctions** with a **uniform clearing price** per market. For each batch it signs a settlement instruction. The **DARKPOOL Relayer** submits it to **`DarkPoolSettlement`**, which independently re-verifies every user signature, limit price, expiry, fill cap and nonce, enforces the single clearing price, and moves vault balances atomically. A matcher that is compromised or malicious **can see orders, but it cannot move funds outside what users signed, and it cannot give two users in the same batch different prices**.

---

## 1. Privacy architecture

### 1.1 Mechanism selection

The comparison table is in `01-ELYSIUM-RESEARCH.md §5`. The decision:

| Stage | Mechanism | Who can see unfilled orders | Status label |
| --- | --- | --- | --- |
| **S1: Sealed Matcher (operator-isolated)** | Client-side HPKE to the matcher key. The matcher runs as a separate process and is the only holder of the private key; API, DB and relayer see only ciphertext | The **matcher operator** (trusted) | Buildable now. Labelled **"Operator-trusted"** in the UI |
| **S2: Attested Sealed Matcher** | The same matcher binary in an Intel TDX or AWS Nitro Enclave. The key is generated inside the enclave. `MatcherRegistry` stores the enclave key + code measurement; clients refuse a key without a valid attestation | Nobody, under the assumptions that the TEE vendor is honest, there is no successful side-channel, and the reproducible build matches the audited code | **Needs external infrastructure** (enclave host). Labelled **"Attested"** only after a live attestation check passes |
| **S3 (research): Unlinkable funding** | Shielded vault notes (Groth16/PLONK, bn254 precompiles) so that a settlement doesn't reveal *which wallet* traded | n/a. This hides the post-trade wallet linkage | Future. Not promised |

**Why not commit–reveal or FHE as the core?** Commit–reveal publishes every order at reveal, including unfilled ones, which is the exact thing DARKPOOL must avoid. FHE and threshold mempools need infrastructure that does not exist on Elysium (§5 of the research). MPC needs ≥2–3 independent operators. The matcher interface is designed so that an MPC backend could replace the TEE later without contract changes, because the contract only verifies a registered matcher signature.

### 1.2 What is public, and what DARKPOOL protects

| Information | Before match | After settlement | Notes |
| --- | --- | --- | --- |
| Order existence, side, size, limit price, expiry | **Protected**: ciphertext only, visible to the matcher | Revealed **only for filled quantity**. Unfilled remainder and limit price stay hidden | The signed order is in calldata at settlement, so its *limit price and total size are visible for orders that fill*. See mitigation 1.3(a) |
| Unfilled / cancelled / expired orders | **Protected** | **Never published** (an on-chain cancel reveals only an opaque hash) | Core guarantee |
| Trader wallet ↔ order | Protected from public and from API/DB | **Public for filled trades** (vault balances change) | S3 targets this. Not solved in S1/S2 |
| Vault deposits and withdrawals (token, amount, wallet) | **Public** | Public | Deposits are decoupled in time from trading |
| Trade amounts and clearing price | n/a | **Public** | Transparent settlement is a requirement |
| Counterparty identity | Hidden from the counterparty before the match | Public on-chain | |
| Order timing | Hidden. Batches settle on a fixed cadence | Batch time is public | Batching removes per-order timing |
| IP address, request timing, ciphertext length | Seen by the intake API | n/a | Ciphertexts are **padded to a fixed size**. Use Tor or a VPN if IP is a concern |

### 1.3 Leakage-reduction techniques (implemented in S1)

a. **Settlement reveals the fill, not the intent.** The on-chain `Order` carries `sellAmount` and `minBuyAmount`, so a filled order reveals its limit. Mitigation: the client can split one intent into several orders with independent random salts. The UI offers this as "conceal size". Its effect is stated in the UI; it is never presented as a guarantee.
b. **Unlinkable intake.** Order submission and status retrieval need **no wallet sign-in**. The order's own signature authorizes it, and status is fetched by a random 128-bit order handle. The operator DB never stores a `wallet → order` index.
c. **Status encrypted to the user.** Each order carries a client-generated X25519 *view key*. The matcher encrypts status updates (`accepted / partially filled / filled / expired / rejected:reason`) to it, so the API stores only ciphertext.
d. **Client-encrypted history.** The user's order list and history are stored as a blob encrypted with a key derived from a deterministic wallet signature (HKDF-SHA256), and kept in the browser (IndexedDB) with an optional encrypted server backup. The server cannot read it.
e. **Matcher key pinned on-chain.** Clients read the HPKE public key from `MatcherRegistry`, never from the API, so a compromised API cannot swap in its own key.
f. **Fixed-size padding and batch cadence** against length and timing analysis.
g. **The relayer submits settlement**, so users never broadcast a trade transaction and the trade isn't tied to a user-originated transaction or gas pattern.

### 1.4 Cryptography: established libraries only

| Need | Choice |
| --- | --- |
| Order encryption | HPKE `DHKEM(X25519, HKDF-SHA256) / HKDF-SHA256 / ChaCha20-Poly1305`, using `@hpke/core` + `@hpke/chacha20poly1305` (RFC 9180 conformant, test-vector checked) |
| Hashing, KDF, AEAD primitives | `@noble/hashes`, `@noble/curves` (audited) |
| Order signatures | EIP-712 typed data with viem. On-chain: OpenZeppelin `EIP712` + `SignatureChecker` (ECDSA + ERC-1271 for Safes) |
| At-rest encryption (DB) | Envelope encryption: AES-256-GCM data keys wrapped by a KMS key (AWS KMS / GCP KMS). Local dev uses a file key, clearly marked **dev-only** |
| TEE attestation (S2) | AWS Nitro attestation documents (COSE_Sign1, AWS root CA) or Intel TDX DCAP quotes, verified with vendor libraries. No hand-written verification |

No custom cryptography is written. DARKPOOL code only composes these primitives, and the composition is covered by tests.

---

## 2. Order matching architecture

### 2.1 Order model (signed by the user, EIP-712)

```solidity
struct Order {
    address maker;           // signer (EOA or ERC-1271 wallet)
    address sellToken;       // allowlisted
    address buyToken;        // allowlisted
    uint128 sellAmount;      // total amount the maker will sell
    uint128 minBuyAmount;    // limit: will not receive less than this for the full sellAmount (pro-rata for partials)
    uint128 minFillSell;     // smallest acceptable partial fill (anti-dust, anti-probing)
    uint128 maxFillPerBatch; // 0 = unlimited. Large-order slicing cap, enforced on-chain
    uint32  minFillInterval; // seconds between fills. TWAP pacing, enforced on-chain
    uint64  validAfter;
    uint64  expiry;          // enforced on-chain
    uint64  epoch;           // must equal makerEpoch[maker]; bumpEpoch() cancels every open order
    address counterparty;    // 0 = any; set = OTC / restricted fill
    bytes32 salt;            // 256-bit random, so orderHash cannot be linked or guessed
}
```

Buy and sell are both expressed as "sell X for at least Y". A BUY of WHYPE with USDC is `sellToken = USDC, buyToken = WHYPE`. Matching operates on these, so there is no ambiguity about base and quote on-chain.

### 2.2 Matcher pipeline

```
 encrypted envelope ─► [Intake API]  stores ciphertext + random handle; rate-limit per IP; size check
                            │  (cannot decrypt)
                            ▼
                     [Sealed Matcher]  (separate process / enclave; only holder of HPKE sk)
   1. decrypt + validate: schema, EIP-712 signature, allowlisted market, expiry, epoch,
      on-chain vault balance ≥ open exposure (via RPC read)
   2. issue signed receipt → encrypted to view key (proof of receipt with timestamp)
   3. enqueue into the market's *sealed* book for the next batch
   4. every Δ (default 1 s ≈ 10 Elysium blocks): run batch auction (below)
   5. sign BatchSettlement → hand to Relayer
   6. on receipt confirmation: update fills, emit encrypted status to each view key
```

### 2.3 Batch auction rules (deterministic, a pure function, property-tested)

Per market, per batch:

1. **Eligible set:** orders received before the batch cutoff that are still valid (expiry, epoch, balance, `minFillInterval` elapsed).
2. **Clearing price:** build aggregate demand and supply curves from the limit prices and find the interval `[pLow, pHigh]` that **maximizes matched volume**. Choose `p*` as follows:
   - if a fresh **reference mid** is available (HyperCore precompile after it ships; before that, no on-chain reference), `p* = clamp(mid, pLow, pHigh)`, which is midpoint execution;
   - otherwise, `p* = (pLow + pHigh) / 2`.
3. **Allocation at `p*`:** strict limit-price priority, then **arrival-time priority** using the matcher's receipt timestamp. Marginal orders at exactly `p*` are filled **pro-rata**. The order's `minFillSell` and `maxFillPerBatch` are respected; a fill below `minFillSell` is dropped and redistributed.
4. **Self-trade prevention:** a maker's buy and sell orders never match each other.
5. Output: a list of `Fill{orderHash, sellFilled, buyFilled}` plus a uniform `clearingPrice`. Rounding is always **in favor of the maker**, and the protocol absorbs dust.

**Why batch auctions instead of continuous matching:** with a uniform price per batch, arriving a few milliseconds earlier inside a batch is worth nothing. That removes latency races and stops a matcher from pricing two users differently in the same batch. The contract enforces the uniform price (§3.3).

### 2.4 Guarantees and their limits

| Guarantee | Enforced by | Holds even if the matcher is malicious? |
| --- | --- | --- |
| No fill worse than the signed limit | Contract | ✅ |
| No fill after expiry, before `validAfter`, or after cancel/epoch bump | Contract | ✅ |
| No overfill and no double execution | Contract (`filled[orderHash]`) | ✅ |
| One price per market per batch | Contract (`clearingPrice` check on every fill) | ✅ |
| TWAP pacing / per-batch cap | Contract | ✅ |
| Reference-band guard (fill within ±X bps of HyperCore mid) | Contract, **once the precompile is live** | ✅ after the upgrade; ❌ before |
| Volume-maximizing price, time priority, fair pro-rata | Matcher code | ❌ Trusted in S1. In S2 it rests on attestation of the audited binary |
| Order confidentiality | Key custody | ❌ in S1 (operator sees orders). S2 under TEE assumptions |
| Liveness / non-censorship of orders | Matcher | ❌ The matcher can ignore orders. Users can always cancel and withdraw on-chain |

---

## 3. Settlement architecture

### 3.1 Contracts (immutable, no proxies)

| Contract | Responsibility |
| --- | --- |
| `DarkPoolVault` | Custody. `deposit`, `depositNative` (wraps HYPE→WHYPE), `withdraw`. Internal `balances[user][token]`. Only `DarkPoolSettlement` can call `internalTransfer`. **Withdrawals can never be paused.** Balance-delta accounting on deposit; allowlisted tokens only |
| `DarkPoolSettlement` | Verifies matcher batch signatures, user EIP-712 signatures, limits, nonces/epochs, fills, uniform price, expiry, OTC restrictions; moves vault balances; emits events. `ReentrancyGuardTransient`, `Pausable` (settlement only) |
| `MatcherRegistry` | Current matcher **signing key** (secp256k1 address), **HPKE public key** (X25519) and **attestation measurement** (S2). Rotations are timelocked and emit events |
| `MarketRegistry` | Allowlisted token pairs, min order sizes, fee bps (hard cap **30 bps** in code), reference-band config |
| Admin | `Ownable2Step` owned by a Safe behind an OpenZeppelin `TimelockController` (≥48 h for fee, registry and market changes; immediate pause-only guardian) |

**Why a vault instead of per-trade approvals:** (1) the funding transaction happens at a different time from the trade, which breaks the timing link; (2) the matcher can check solvency before matching, so a batch can't be griefed by a revoked approval; (3) settlement is pure internal accounting, so there are no external token calls during settlement and a malicious token cannot reenter mid-batch.

### 3.2 Interfaces (sketch)

```solidity
interface IDarkPoolVault {
    event Deposited(address indexed user, address indexed token, uint256 amount);
    event Withdrawn(address indexed user, address indexed token, uint256 amount, address to);
    function deposit(address token, uint256 amount) external;
    function depositNative() external payable;                 // wraps to WHYPE
    function withdraw(address token, uint256 amount, address to) external;
    function balanceOf(address user, address token) external view returns (uint256);
    function internalTransfer(address token, address from, address to, uint256 amount) external; // onlySettlement
}

interface IDarkPoolSettlement {
    struct Fill { Order order; bytes signature; uint128 sellFilled; uint128 buyFilled; }
    struct Batch {
        uint64  batchId;          // strictly increasing per market
        bytes32 marketId;
        uint256 clearingPriceX96; // buyToken per sellToken for the base→quote direction, Q96 fixed point
        uint64  deadline;         // batch must land before this timestamp
        Fill[]  fills;            // must net to zero per token
    }
    event BatchSettled(bytes32 indexed marketId, uint64 indexed batchId, uint256 clearingPriceX96, uint256 baseVolume, uint256 fills);
    event OrderFilled(bytes32 indexed orderHash, uint128 sellFilled, uint128 buyFilled);  // no maker topic indexed
    event OrderCancelled(bytes32 indexed orderHash);
    event EpochBumped(address indexed maker, uint64 newEpoch);

    function settleBatch(Batch calldata batch, bytes calldata matcherSig) external;  // permissionless submit, matcher-signed
    function settleOTC(Fill calldata a, Fill calldata b) external;                   // both orders name each other as counterparty
    function cancel(bytes32[] calldata orderHashes) external;                       // msg.sender must be maker (hash preimage supplied)
    function bumpEpoch() external;                                                   // cancel-all
    function filled(bytes32 orderHash) external view returns (uint128 sellFilled, uint64 lastFillAt);
}
```

### 3.3 Checks per `settleBatch` (all or nothing)

1. `matcherSig` recovers to `MatcherRegistry.signer()` over `EIP712(Batch)`, then `batchId > lastBatchId[marketId]` (replay protection) and `block.timestamp ≤ deadline`.
2. For every fill:
   - `SignatureChecker.isValidSignatureNow(order.maker, orderHash, sig)` (ECDSA, rejecting malleable `s`, or ERC-1271)
   - `validAfter ≤ now ≤ expiry`, `order.epoch == makerEpoch[maker]`, `!cancelled[orderHash]`
   - market tokens match `marketId`; `counterparty == 0` (batch path)
   - `filled + sellFilled ≤ sellAmount`, `sellFilled ≥ minFillSell` (or the remaining amount), `sellFilled ≤ maxFillPerBatch`, `now ≥ lastFillAt + minFillInterval`
   - **limit:** `buyFilled * sellAmount ≥ minBuyAmount * sellFilled` (512-bit `mulDiv`, no rounding against the maker)
   - **uniform price:** `buyFilled/sellFilled` equals `clearingPrice` in the fill's direction within 1 unit of rounding, favoring the maker
3. **Conservation:** per token, Σ debited = Σ credited + fee. The contract can never mint value.
4. Apply `internalTransfer`s through the vault, update `filled`, emit events.

The relayer cannot alter a batch (it is matcher-signed). The matcher cannot forge user orders (they are user-signed). The contract trusts neither beyond what is listed in §2.4.

### 3.4 OTC settlement

Two parties negotiate over an **end-to-end encrypted channel**: messages are HPKE-encrypted to each party's session key and relayed as ciphertext by the API. Each party then signs an `Order` with `counterparty` set to the other. Either party calls `settleOTC(a, b)`. The contract checks mutual counterparty binding and both limits. The matcher is not involved, and the operator never sees the terms in plaintext.

### 3.5 Lit-market fallback (optional, off by default)

The unfilled remainder of an order may be routed to a verified AMM **only if the user opted in when signing**, with an explicit `minBuyAmount` that the router call enforces. This is blocked until Uniswap's Elysium deployments are merged upstream (see the research doc §3). Because Elysium has no public mempool, sandwich risk comes mainly from the sequencer and Timeboost holders, and the signed `minBuyAmount` bounds it.

---

## 4. Threat model

### 4.1 Assets

User funds in the vault; order confidentiality; linkage between a wallet and its orders and strategy; matcher keys (signing and HPKE); integrity of settlement; availability.

### 4.2 Adversaries, capabilities, mitigations

| Adversary | Can | Cannot (mitigation) | Residual risk |
| --- | --- | --- | --- |
| **Public observer / analytics firm** | Read every block, vault deposits and withdrawals, settlements | See unfilled, cancelled or expired orders (never on-chain); see order timing (batched) | Links wallets to *filled* trades and limit prices; deposit/withdraw patterns |
| **MEV searcher** | See sequenced transactions in the feed; backrun | Front-run or sandwich settlement (fixed signed prices, no public mempool, uniform price) | Lit fallback (if enabled) is bounded by `minBuyAmount` |
| **Elysium sequencer (Conduit) / Timeboost holder** | See settlement transactions before inclusion; reorder or censor | Change settlement prices; steal funds | Delay or censorship (users have forced inclusion via the HyperEVM delayed inbox for cancel and withdraw) |
| **Malicious counterparty** | Submit adversarial orders: dust, probing at many prices, self-referential | Get filled below its limit; **probe the book** (`minFillSell`, per-IP and per-maker rate limits, batch-only fills, no quotes returned) | Order-probing through tiny real fills, raised in cost by the minimum size |
| **Compromised API / DB / insider (non-matcher)** | Read ciphertexts, IPs, timing; drop requests | Decrypt orders (no key); swap the matcher key (pinned on-chain); forge orders | Metadata (IP, timing). Dropping orders is visible to users, who get no signed receipt |
| **Compromised relayer** | Withhold or delay batches | Modify batches (matcher-signed); steal | Liveness only. Anyone can resubmit a signed batch |
| **Malicious or compromised matcher (S1)** | **Read every order**; front-run on other venues; censor; pick any price inside users' limits but uniform per batch | Settle below a limit; overfill; double-execute; settle expired or cancelled orders; give different prices within a batch; move funds outside fills | **Confidentiality is lost in S1**. That is the trust assumption, and the UI shows it. S2 reduces it |
| **Matcher in TEE (S2)** | Side-channel attacks on the enclave; a malicious hardware vendor | Read orders without breaking the TEE | TEE breaks have happened historically; key rotation + short order lifetimes limit the damage |
| **Malicious token** | Reentrancy, fee-on-transfer, rebasing, false returns, blocklists | Reach the vault: tokens are **allowlisted** (only verified WHYPE/USDC at launch), with balance-delta deposits, `SafeERC20`, reentrancy guard, and no token calls during settlement | A USDC blocklist can freeze one user's withdrawal (inherent to USDC) |
| **Phishing / malicious frontend** | Ask the user to sign a bad order | — | EIP-712 shows readable fields; `chainId` + `verifyingContract` in the domain; the app shows a human-readable preview. A malicious copy of the frontend remains a risk |
| **Admin key compromise** | Change fees (capped at 30 bps), rotate the matcher (timelocked), pause settlement | Pause withdrawals; take vault funds (no such function); upgrade (immutable) | A rotated malicious matcher after the 48 h timelock; users can watch for and react to `MatcherRotated` |
| **Cross-chain / replay** | Replay signatures on testnet ↔ mainnet or another deployment | EIP-712 domain separator includes `chainId` and the contract address; `batchId` monotonic; `filled` map | — |

### 4.3 Explicit non-goals

DARKPOOL does **not** provide anonymity, does not hide filled trades, does not hide vault balances, and makes no claim of privacy against the matcher operator in S1. The UI says "private order book", never "anonymous".

---

## 5. Development roadmap

Status labels used throughout the app and docs: **LIVE-MAINNET · LIVE-TESTNET · DEV-MOCK · NEEDS-EXTERNAL-INFRA**.

| # | Phase | Deliverables | Exit criteria |
| --- | --- | --- | --- |
| 1 | Research ✅ | `01-ELYSIUM-RESEARCH.md` | Done (this submission) |
| 2 | Architecture ✅ | This document | **Your approval** |
| 3 | UI/UX | Design tokens (near-black/charcoal, violet accent), components, landing page, terminal and all 10 pages wired to real data hooks, with honest empty states | Pages render on desktop and mobile; Playwright snapshots; no hard-coded market data |
| 4 | Core infrastructure | `packages/matching` (pure engine + property/fuzz tests), `packages/crypto` (HPKE wrappers + RFC vectors), intake API, matcher service (S1), encrypted status, relayer | The engine passes the invariant suite: no limit violation, conservation, uniform price, determinism |
| 5 | Contracts + chain | Vault, Settlement, MatcherRegistry, MarketRegistry; Foundry unit, fuzz, invariant and adversarial suites; deploy scripts; **Elysium testnet (99801)** deploy, then mainnet after review | ≥95% line coverage on core contracts; Slither clean or triaged; fork tests against live WHYPE/USDC |
| 6 | Privacy hardening | Padding, unauthenticated intake, client-encrypted history, leakage analysis report, adversarial probes; **S2 enclave build** (Nitro or TDX) with reproducible-build measurement | Leakage report; attestation verified end-to-end when an enclave host is provided |
| 7 | QA | Integration tests (anvil fork of Elysium mainnet), two-wallet end-to-end trade on testnet, wallet connectivity (MetaMask, WalletConnect), responsive checks, `KNOWN-LIMITATIONS.md` | A real two-party testnet trade settles, with transaction hashes recorded in the docs |
| 8 | Advanced | Hidden LP liquidity (resting large orders with `minFillSell`), TWAP slicing (on-chain pacing), OTC desk, private portfolio, protocol stats | Each feature ships with tests and its guarantee stated |

**Mainnet deployment needs:** an external audit (Cantina/Spearbit are listed in Elysium's ecosystem), a funded relayer key, an Alchemy or dRPC key, a WalletConnect project ID, and a hosted Postgres and Redis. Until those exist, the app will run against testnet and label it.

**Dependencies you will need to provide:** WalletConnect Cloud project ID; Alchemy Elysium API key (optional; the public RPC works for development); an enclave host for S2 (AWS account with Nitro, or a TDX provider); testnet HYPE from the faucet or bridge for the deployer and relayer.

---

## 6. Project folder structure

The proposal is a self-contained pnpm workspace in `darkpool/`, inside this repository on the assigned branch. The existing RADAR code stays untouched.

```
darkpool/
├── contracts/                      Foundry
│   ├── src/
│   │   ├── DarkPoolVault.sol
│   │   ├── DarkPoolSettlement.sol
│   │   ├── MatcherRegistry.sol
│   │   ├── MarketRegistry.sol
│   │   ├── interfaces/             IDarkPoolVault, IDarkPoolSettlement, IMatcherRegistry, IWHYPE
│   │   └── libraries/              OrderLib (EIP-712 hashing), FillMath (mulDiv limit/price checks)
│   ├── test/
│   │   ├── unit/                   per-contract behaviour
│   │   ├── fuzz/                   limit/price/rounding fuzzing
│   │   ├── invariant/              conservation, no-overfill, solvency
│   │   ├── adversarial/            malicious tokens, invalid/malleable sigs, replay, cross-chain,
│   │   │                           forged batches, non-uniform price, self-trade, expired, cancelled
│   │   ├── fork/                   against live Elysium WHYPE/USDC
│   │   └── mocks/                  ReentrantToken, FeeOnTransferToken, FalseReturnToken, ERC1271Wallet
│   ├── script/                     Deploy.s.sol, ConfigureMarkets.s.sol
│   └── foundry.toml
├── packages/
│   ├── chain/                      Elysium chain defs (99901/99801), verified addresses, ABIs
│   ├── sdk/                        Order types, EIP-712 builders, envelope encrypt, status decrypt
│   ├── crypto/                     HPKE + envelope-encryption wrappers (audited libs only) + RFC 9180 vectors
│   ├── matching/                   Pure deterministic batch-auction engine + property tests
│   └── db/                         Prisma schema: ciphertexts, handles, batches, settlements (no wallet→order index)
├── services/
│   ├── api/                        Intake (ciphertext), encrypted status, OTC ciphertext relay, stats API
│   ├── matcher/                    Sealed Matcher (S1 process; S2 enclave image + attestation)
│   ├── relayer/                    Batch submission, nonce management, gas, receipt tracking, resubmission
│   └── indexer/                    Settlement/vault event indexer → public stats, settlement prints
├── apps/
│   └── web/                        Next.js 15 + TypeScript + Tailwind + wagmi/viem
│       └── src/app/
│           ├── (marketing)/page.tsx           1 Landing
│           ├── trade/[market]/                2 Terminal + 3 Order submission panel
│           ├── markets/                       4 Markets & pairs
│           ├── pools/                         5 Private liquidity pools (vault + LP resting orders)
│           ├── otc/                           6 OTC desk
│           ├── portfolio/                     7 Private portfolio (client-side only)
│           ├── orders/                        8 Order history (client-decrypted)
│           ├── stats/                         9 Protocol statistics (indexed on-chain data only)
│           └── docs/                          10 Documentation (MDX: privacy model, trust, limitations)
├── docs/
│   ├── 01-ELYSIUM-RESEARCH.md
│   ├── 02-ARCHITECTURE.md
│   ├── THREAT-MODEL.md, LEAKAGE-ANALYSIS.md, KNOWN-LIMITATIONS.md   (later phases)
└── docker-compose.yml              postgres, redis, anvil (Elysium fork), services
```

### Data sources in the UI

- **Price chart:** HyperCore HYPE/USDC spot candles from Hyperliquid's public info API, labelled **"Reference: HyperCore"**, with DARKPOOL's own settlement prints overlaid from the indexer. There are no synthetic candles. Once the precompile ships, the reference is cross-checked on-chain.
- **Order book:** **none is shown.** The terminal shows *your* orders, decrypted locally.
- **Liquidity and volume:** only vault TVL (on-chain) and settled volume (indexed events). The empty state says "No trades have settled yet".

---

## 7. Decisions needed from you

1. **Approve S1 → S2** (operator-isolated matcher now, attested TEE next) as the privacy mechanism, with the trust labelling above.
2. **Vault-based funding** (deposit first, then trade) instead of per-trade approvals.
3. **Frequent batch auctions** (default Δ = 1 s) with a uniform clearing price, instead of continuous matching.
4. **Launch market:** WHYPE/USDC only, the canonical tokens. Other tokens are added through the timelocked allowlist after verification.
5. **Location:** `darkpool/` in this repository on branch `claude/funny-heisenberg-wm36ij`.
6. **TEE target for S2:** AWS Nitro Enclaves (simplest attestation tooling) or Intel TDX (e.g. through a hosted provider).
