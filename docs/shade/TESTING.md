# SHADE — Testing

| Suite | Command | What it proves |
| --- | --- | --- |
| Protocol core | `pnpm --filter @shade/stealth test` | Scheme-1 cryptography matches the ScopeLift reference SDK (100 randomised rounds plus pinned vectors). Derived keys control their stealth addresses. Hostile input never throws. Metadata is byte-identical to the reference. Signed requests detect tampering. Live Elysium announcements decode. The canonical creation bytecode deploys to runtime identical to Elysium mainnet. |
| App logic | `pnpm --filter @shade/app test` | Env and network config. Protocol verification (canonical, missing, mismatched, wrong chain, unreachable RPC). Vault encryption (tamper, cross-identity, backups). Private send (native, ERC-20 with gas allowance, invoice tags, failure before announce). Registry resolution. Scanning (tiny chunks, resume, provider range limits, receipts, watch-only parity). Sweeping (exact accounting, tokens and gas, missing-gas failure, dust). Invoice tracking end to end. |
| Live chain | `LIVE_RPC=1 pnpm --filter @shade/app exec vitest run -t live` and `node scripts/shade/verify-elysium.mjs` | The real Elysium mainnet deployment is canonical and usable. |
| End to end | `pnpm --filter @shade/app test:e2e` | A production build in Chromium against a local chain with the canonical contracts. Covers security headers, locked states, unlock with the double-sign check, lock and reload behaviour, watch-only export and import, paying a link in HYPE and ERC-20, discovery, collection to a fresh wallet with privacy warnings, registry publish and pay-by-address, invoice create → verify → pay → paid, tampered-request rejection, and mobile layout. |

Transaction tests never mock contracts. They run against the canonical ERC-5564 and ERC-6538 contracts, deployed from their creation bytecode on an in-process ganache chain (`@shade/stealth/testing`), plus a compiled ERC-20 (`packages/stealth/test/contracts/TestToken.sol`).

The E2E suite starts that chain itself (`e2e/global-setup.ts`). Run `pnpm --filter @shade/app chain:local` to keep one running for manual testing, and point the dev server at it with the variables it prints.

In a sandbox with a preinstalled Chromium, run `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm --filter @shade/app test:e2e`.
