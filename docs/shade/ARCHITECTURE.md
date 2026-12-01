# SHADE — Architecture

SHADE is a non-custodial stealth-payment app for Kinetiq Elysium (chain 99901). It has **no backend**. The browser does all cryptography, reads the chain over public JSON-RPC, and sends transactions through the user's wallet. Key material never leaves the tab.

Research and on-chain verification: [RESEARCH.md](RESEARCH.md).

## Layout

```
packages/stealth/            @shade/stealth — protocol core (pure TS, no React, no I/O)
  src/abi.ts                 ERC-5564 Announcer, ERC-6538 Registry, minimal ERC-20 ABIs
  src/constants.ts           scheme id, canonical addresses, topics, metadata markers,
                             VERIFIED_DEPLOYMENTS (chain → address + scan start block)
  src/bytecode.ts            opcode-aware runtime fingerprint + checkRuntimeCode()
  src/canonical-bytecode.ts  canonical creation bytecode (for local EVM / self-deployment)
  test/evm.ts                in-process ganache (shanghai) harness, exported as
                             "@shade/stealth/testing"
  test/fixtures/             live Elysium runtime code captured over RPC

apps/shade/                  @shade/app — Next.js 16 (App Router, Turbopack)
  src/config/env.ts          zod schema for every NEXT_PUBLIC_* variable
  src/config/networks.ts     builds ShadeNetwork[] (mainnet, optional testnet, optional local)
  src/config/index.ts        resolved config singletons
  src/lib/protocol-status.ts verifyProtocol(): chain-id check + bytecode verification
  src/lib/wagmi.ts           wagmi config (EIP-6963 discovery + injected), batched HTTP
  src/hooks/                 React Query hooks over lib/
  src/components/            UI (Milestone 3 adds the design system)
  test/                      vitest: env, networks, protocol verification (local + live)

scripts/shade/verify-elysium.mjs   dependency-free live verifier
```

Implemented modules:

| Module | Responsibility |
| --- | --- |
| `stealth/src/keys.ts`, `scheme1.ts`, `meta-address.ts`, `metadata.ts`, `announcement.ts` | key derivation from a signature; generate, match and spend stealth addresses; codecs; announcement parsing |
| `stealth/src/links.ts`, `requests.ts` | pay links, receipts, signed payment requests and invoices, private invoice tags |
| `app/src/lib/vault/` | in-memory key session (auto-lock), AES-GCM encrypted IndexedDB store, watch-only viewing keys |
| `app/src/lib/send/` | recipient resolution (incl. ERC-6538), payment planning, fees, execution (EIP-5792 batch or sequential) |
| `app/src/lib/scan/`, `lib/sweep/` | incremental announcement scanner, holdings, receipt import, local-key sweeping |
| `app/src/lib/merchant.ts`, `lib/history.ts` | request and invoice tracking; sent and swept ledger |
| `app/e2e/` | Playwright suite, local chain (`local-chain.mjs`), EIP-6963 test wallet |

Routes: `/` (landing), `/pay` (public: pay links, requests, invoices), `/app` (overview), `/app/receive`, `/app/send`, `/app/collect`, `/app/requests`, `/app/invoices`, `/app/history`, `/app/identity`, `/app/security`.

See also [DEPLOYMENT.md](DEPLOYMENT.md), [TESTING.md](TESTING.md) and [SECURITY.md](SECURITY.md).

## Principles

1. **Configuration never enables a feature by itself.** Contract addresses come from env or from `VERIFIED_DEPLOYMENTS`, and `verifyProtocol()` must confirm them against the live RPC. It checks that the chain id matches and that the code fingerprint equals the canonical one. Sending, scanning and registry features are gated on `canAnnounce` / `canUseRegistry`.
2. **No invented values.** The defaults are viem's published Elysium chain definitions and deployments verified on-chain. Testnet contracts are unset until an operator deploys and configures them.
3. **Pure core, thin app.** Everything cryptographic or protocol-level lives in `@shade/stealth`. It is deterministic and has no I/O, so it can be tested exhaustively and cross-checked against the ScopeLift reference SDK.
4. **Real execution in tests.** Transaction paths are tested against the canonical contracts deployed from their creation bytecode on an in-process EVM. There are no mocked contract responses. A live-RPC suite runs when `LIVE_RPC=1` is set.
5. **Browser hardening.** A strict CSP allows `connect-src` only to the configured RPC origins, `frame-ancestors 'none'` blocks framing, the app sends no referrer, and it loads no third-party scripts or fonts. Fonts are self-hosted from npm.

## Configuration

See [`apps/shade/.env.example`](../../apps/shade/.env.example). All variables are public and optional:

| Variable | Default |
| --- | --- |
| `NEXT_PUBLIC_ELYSIUM_RPC_URL` / `_EXPLORER_URL` | `https://rpc.elysium.kinetiq.xyz` / `https://elysium.kinetiq.xyz` (viem) |
| `NEXT_PUBLIC_ELYSIUM_{ANNOUNCER,REGISTRY}_ADDRESS` / `_START_BLOCK` | verified canonical deployments (781319 / 781450) |
| `NEXT_PUBLIC_ENABLE_TESTNET` | `false`; when enabled, contracts must be set explicitly |
| `NEXT_PUBLIC_LOCAL_RPC_URL`, `_CHAIN_ID`, `_ANNOUNCER_ADDRESS`, `_REGISTRY_ADDRESS` | unset (local development chain) |
| `NEXT_PUBLIC_DEFAULT_CHAIN_ID` | first enabled network |
| `NEXT_PUBLIC_APP_URL` | unset (used to build shareable links) |

Invalid values fail the build with one message that lists every bad variable.

## Commands

```bash
pnpm install
pnpm shade:dev            # http://localhost:3100
pnpm shade:test           # @shade/stealth + @shade/app unit/integration tests
pnpm shade:build
pnpm shade:verify-chain   # live Elysium checks (NODE_USE_ENV_PROXY=1 behind a proxy)
LIVE_RPC=1 pnpm --filter @shade/app exec vitest run -t live
```

## Stack

Next.js 16.4, React 19.3, TypeScript 5.9, Tailwind CSS 4.3, wagmi 3.7, viem 2.57 (first line with `kinetiqElysium`), TanStack Query 5, Framer Motion 14, zod 4, `@noble/curves` / `@noble/hashes` 2.4, vitest 3, and ganache 7.9 for tests. Every version is pinned exactly.
