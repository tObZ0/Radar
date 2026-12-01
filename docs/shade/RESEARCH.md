# SHADE — Milestone 1: Research and technical feasibility

Researched 2026-12-01. Every on-chain fact below was checked against live RPCs. Re-run the checks with:

```bash
node scripts/shade/verify-elysium.mjs      # add NODE_USE_ENV_PROXY=1 behind an HTTPS proxy
```

**Verdict: feasible on Elysium mainnet with no new contracts.** The canonical ERC-5564 Announcer and ERC-6538 Registry are deployed on Elysium mainnet with canonical bytecode, and other apps already use them. The Elysium testnet has neither contract, so testnet work needs a self-deployed pair, configured through env vars.

---

## 1. Workspace

The repository holds **RADAR**, a complete and unrelated product: a pnpm monorepo with `apps/web`, `apps/worker` and `packages/{chains,core,db}`. It ships its own tests, CI, Docker and Vercel config.

Decision: **preserve RADAR untouched and add SHADE as new workspace members**. SHADE shares only the toolchain: pnpm, TypeScript and vitest. It also reuses the existing in-process ganache + solc-js test pattern (`packages/core/test/evm.ts`) for transaction tests.

## 2. Which "Elysium"

Two unrelated chains are called Elysium:

| | **Kinetiq Elysium** (target) | Vulcan Forged Elysium (not used) |
| --- | --- | --- |
| Chain ID | **99901** mainnet / **99801** testnet | 1338 / 1339 (sources disagree) |
| Gas token | **HYPE** (18 decimals) | LAVA |
| Type | Arbitrum Orbit rollup settling to HyperEVM (999); 100 ms blocks | separate L1 |
| Stealth ecosystem | EIDOLON, ephemeral.money and others use ERC-5564 here | none found |

EIDOLON's own page reads "ERC-5564 stealth addresses on Elysium", shows the badge "Elysium · 99901", uses HYPE and links to `elysium.kinetiq.xyz`. SHADE targets **Kinetiq Elysium**.

## 3. Chain configuration (verified)

Source: viem 2.58.8 chain definitions `kinetiqElysium` / `kinetiqElysiumTestnet` (shipped in the npm package). The chain IDs were confirmed by live `eth_chainId` calls.

| Item | Mainnet | Testnet |
| --- | --- | --- |
| Chain ID | 99901 (`0x1863d`) ✅ live | 99801 (`0x185d9`) ✅ live |
| Public RPC | `https://rpc.elysium.kinetiq.xyz` ✅ | `https://testnet-rpc.elysium.kinetiq.xyz` ✅ |
| Explorer (UI) | `https://elysium.kinetiq.xyz` | `https://testnet.elysium.kinetiq.xyz` |
| Explorer API | `/api` per viem, but **behind a Vercel bot checkpoint** for non-browser clients | same |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` ✅ deployed | ✅ deployed |
| Base fee observed | ~0.5 gwei | ~0.1 gwei |
| Archive state | ✅ `eth_getCode` at historical blocks works | — |
| `eth_getLogs` | ✅ 13.4M-block range in one request (mainnet) | — |

Consequences:
- SHADE reads everything over **JSON-RPC only**. The explorer is used for outbound links, never as an API dependency.
- Scanning can use large log ranges, but the scanner still chunks adaptively in case private RPC providers have lower limits.
- All values are env-overridable (`NEXT_PUBLIC_ELYSIUM_RPC_URL`, etc.). The defaults are the viem-published endpoints, so no endpoint is invented.

## 4. ERC-5564 / ERC-6538 infrastructure (verified)

Canonical addresses come from `@scopelift/stealth-address-sdk@1.0.0-beta.5` (`dist/config/contractAddresses.js`). These are CREATE2 singletons at the same address on every chain where they are deployed.

| Contract | Address | Elysium mainnet | Elysium testnet |
| --- | --- | --- | --- |
| ERC5564Announcer | `0x55649E01B5Df198D18D95b5cc5051630cfD45564` | ✅ deployed at block **781319**; runtime is byte-identical to canonical | ❌ no code |
| ERC6538Registry | `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` | ✅ deployed at block **781450**; matches canonical apart from chain-specific immutables | ❌ no code |

Bytecode was checked by comparing the deployed runtime against the SDK's canonical creation bytecode. The verifier pins a fingerprint: sha256 of the runtime with PUSH32 immediates zeroed, found by walking opcodes. `packages/stealth/test/bytecode.test.ts` deploys the canonical creation bytecode to a local EVM and confirms the same fingerprint.

**Live usage on mainnet:** 2 `Announcement` events exist, both scheme 1 with native HYPE and 0.0199 HYPE each, plus 1 `StealthMetaAddressSet` registration. The metadata follows the spec layout exactly:

```
viewTag(1) | 0xeeeeeeee(4) | 0xEeee…EEeE(20) | amount(32)   = 57 bytes
```

So SHADE stays interoperable with EIDOLON and any other ERC-5564 wallet on Elysium: it can find payments made by other apps, and other apps can find SHADE's.

Interfaces SHADE uses:
- `announce(uint256 schemeId, address stealthAddress, bytes ephemeralPubKey, bytes metadata)`
- `event Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata)`, topic0 `0x5f0eab80…f4e7`
- `registerKeys(uint256 schemeId, bytes stealthMetaAddress)`, `stealthMetaAddressOf(address registrant, uint256 schemeId)`, `event StealthMetaAddressSet`

## 5. Cryptography choice

| Option | Assessment |
| --- | --- |
| `@scopelift/stealth-address-sdk` | The reference implementation, but **beta**. Its ESM build imports relative paths without `.js` extensions, so it breaks under plain Node ESM. It depends on `@noble/secp256k1` v2 and `graphql-request`. **Used as the test oracle, not at runtime.** |
| `@noble/curves` (secp256k1) + `@noble/hashes` | Audited, already a transitive dependency of viem, and tree-shakeable. **Chosen** for the runtime implementation of scheme 1. |

Scheme 1 (secp256k1 with view tags), as implemented by the reference:
- Meta-address: `st:<chain>:0x<spendPub(33)><viewPub(33)>` with compressed keys.
- Send: random `r`, `R = r·G`, `s = keccak256(compress(r·V))`, `viewTag = s[0]`, `P = S + s·G`, `stealth = address(P)`.
- Scan: `s = keccak256(compress(v·R))` and reject early on a view-tag mismatch. Otherwise recompute `P`.
- Spend: `p = (spendPriv + s) mod n`.

The `@shade/stealth` package will be cross-tested against the SDK. For identical ephemeral keys it must produce identical addresses, view tags and stealth private keys. It will also be tested against the two live mainnet announcements for decoding.

**Key derivation** follows the established pattern used by the SDK, EIDOLON and Umbra. SHADE's wallet signs a fixed, domain-bound SHADE message. Then `spendPriv = keccak256(sig[0:32])` and `viewPriv = keccak256(sig[32:64])`. Keys are deterministic, never stored unencrypted and never sent anywhere. SHADE checks determinism by signing twice and refuses to continue if the two signatures differ.

## 6. Reference product (EIDOLON) and SHADE scope

EIDOLON (eidolonapp.xyz) is a single-page, serverless console with three tabs: Receive (sign → pay link), Send (native HYPE only) and Collect (scan or paste a receipt → sweep). It warns users to sweep to fresh wallets and to delay sweeps.

SHADE keeps the non-custodial, browser-only crypto model and adds:

| Area | EIDOLON | SHADE |
| --- | --- | --- |
| Assets | native HYPE | HYPE **and ERC-20** (spec metadata with `transfer` selector) |
| Identity | link only | link + **ERC-6538 registry** publish/lookup (pay a plain `0x` address that has registered keys) |
| Discovery | scan / receipt | incremental scanner with view-tag fast path, persisted cursor, live watch |
| Collection | sweep | sweep native and ERC-20, gas-aware max sweep, batch sweep, privacy warnings |
| Merchant | — | payment requests (amount, asset, memo, expiry) and invoices with paid/partial/expired tracking |
| History | — | sent / received / swept ledger, encrypted locally, export and import |
| Security | — | key session lock, auto-wipe, determinism check, viewing-key export for read-only auditors |
| UI | one page | multi-page app |

## 7. Constraints and risks

1. **ERC-20 sweeping needs gas at the stealth address.** Funding it from the recipient's main wallet would link the two. Plan: when sending an ERC-20, SHADE also sends a small HYPE gas stipend to the stealth address. The amount is configurable and disclosed to the sender. This needs sequential transactions (stipend, token transfer, announce), or one batched EIP-5792 `wallet_sendCalls` request where the wallet supports it. No custom contract is introduced.
2. **Testnet has no announcer or registry.** Development and E2E runs use (a) local ganache with the canonical creation bytecode and (b) optionally a self-deployed testnet pair, set through `NEXT_PUBLIC_ANNOUNCER_ADDRESS_TESTNET` / `NEXT_PUBLIC_REGISTRY_ADDRESS_TESTNET`. Contracts are verified by bytecode at runtime, and the UI disables features when a contract is missing.
3. **Arbitrum Orbit gas.** Gas estimates include a parent-chain data component. A max native sweep must reserve `gasLimit × maxFeePerGas`. Unused gas is refunded to the stealth address as dust, which is unavoidable without a relayer and is shown to the user.
4. **Invoices without a server.** Invoices and requests are encoded into signed, shareable links. Merchant state lives in the browser, encrypted with a key derived from the viewing key, so the same wallet can restore it after an import. An optional server sync is a later decision and is not required for any feature.
5. **Privacy limits** (shown in-app): the sender, amount and timing stay public. Sweeping to a linked wallet or sweeping immediately reduces privacy. Payment requests reveal the requested amount to whoever holds the link.
6. **Unaudited.** SHADE will carry a beta and unaudited notice. The cryptography is limited to a small, heavily tested module.
7. **Network egress in this sandbox:** Elysium hosts were allowed for this session (the "Radar (Elysium access)" environment). CI runs the offline test suites, and `verify-elysium.mjs` is the live check.

## 8. Planned architecture (Milestone 2)

```
packages/stealth     @shade/stealth — pure TS: scheme-1 crypto, meta-address codec, key derivation,
                     metadata codec, announcement decoding, link / request / invoice codecs.
                     No React, no network. Exhaustively unit-tested + cross-tested with ScopeLift SDK.
apps/shade           Next.js App Router + TypeScript + Tailwind v4 + wagmi + viem + Framer Motion.
  src/config         chain + contract config from env (verified at runtime by bytecode check)
  src/lib/chain      announcer / registry / ERC-20 clients, scanner, sweeper, gas logic
  src/lib/vault      in-memory key session, encrypted local store (WebCrypto AES-GCM)
  src/app            /, /app (overview), /receive, /send, /collect, /requests, /invoices,
                     /history, /identity, /security, /pay/[link]
scripts/shade        verification and deployment helpers
```

## Sources

- viem 2.58.8 npm package: `chains/definitions/kinetiqElysium.ts`, `kinetiqElysiumTestnet.ts`, `elysiumTestnet.ts`
- `@scopelift/stealth-address-sdk@1.0.0-beta.5` npm package: contract addresses, canonical bytecode, scheme-1 implementation
- Live JSON-RPC: `rpc.elysium.kinetiq.xyz`, `testnet-rpc.elysium.kinetiq.xyz`
- [eidolonapp.xyz](https://eidolonapp.xyz/) (reference product)
- [QuickNode — What is Elysium](https://www.quicknode.com/guides/hyperliquid/what-is-elysium), [Bitquery — Elysium chain ID](https://docs.bitquery.io/docs/blockchain/elysium/elysium-chain-id-rpc/), [Sequence — Vulcan Forged Elysium](https://docs.sequence.xyz/solutions/chainlist/non-integrated/elysium)
- [ephemeral.money](https://ephemeral.money/) (Elysium listed among its ERC-5564 chains)
- [ERC-5564](https://eips.ethereum.org/EIPS/eip-5564), [ERC-6538](https://eips.ethereum.org/EIPS/eip-6538)
