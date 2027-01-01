# QRYPT technical report

1 January 2027. Everything under "Tested" was run on this date, on the code in this repository.

## Summary

The site, both algorithms, read-only verification on X Layer Testnet and the Solidity contract work and are tested. **Nothing has been deployed**: no website, and no contract. Recording a verification in a transaction has been tested only on a local EVM, because a real one needs an account holding test OKB.

## Where the facts come from

| Question | Source |
|---|---|
| Algorithms, sizes, precompile addresses, byte layouts | `okx/xlayer-sdk`, `pqc/`, commit `3116195` (15 December 2026), vendored in `packages/xlayer-pqc` |
| Chain ID, RPC, explorer URL | `okx/xlayer-docs`, and the live endpoints |
| Testnet-only status | OKX announcement of 14 December 2026, and the official demo page |
| What the networks actually do | Direct calls to testnet and mainnet |

OKX's PQC developer page (`/onchainos/dev-docs/xlayer/testnetpqc`) is behind a captcha and was **not read**.

## Mainnet

The sources conflict. OKX says the release is testnet only. But on 1 January 2027 the same addresses on mainnet accepted valid signatures and rejected altered ones, for both algorithms, on two RPC endpoints. QRYPT therefore shows a live mainnet check labelled "Unverified" and offers no mainnet verification. Revisit this when OKX documents mainnet support.

## Fully functional

- **Security Lab**: key generation, export and import, signing, verification, playground and session history, for ML-DSA-65 and SLH-DSA-SHA2-128s.
- **Read-only verification** against the real testnet precompiles, with no wallet.
- **Live network status**, using a known-good signature and an altered copy.
- **Developer docs**, showing the same example files that the tests run or compile.

## Tested

| Area | Result |
|---|---|
| OKX SDK suite, with NIST ACVP and Wycheproof vectors for ML-DSA and NIST key generation vectors for SLH-DSA | 48 passed |
| QRYPT unit and contract tests, with 21 NIST signature vectors for SLH-DSA-SHA2-128s | 94 passed |
| Browser tests on the production build: every tool, wallet flow, failures, all 19 pages at three screen sizes, WCAG 2.1 AA rules (axe), links, CSP | 78 passed |
| The production site against the real testnet, in a browser | 1 passed |
| TypeScript, ESLint, production build | Clean |

Live testnet checks are included in the 94: fresh signatures accepted, altered ones rejected, and the compiled contract run on testnet's own EVM against the real precompiles. That last check uses an `eth_call` state override, which needs no deployment. The alternative RPC was checked by hand with both algorithms.

The browser tests also confirm that private keys do not appear in network requests or browser storage, and that the browser blocks the signing worker from using the network.

## Not verified

- **A real testnet deployment and transaction.** The same flow passed on the local EVM, with real signed transactions, receipts and events.
- **Real wallets.** The tests use a wallet that follows the same standard (EIP-6963) and signs real transactions. OKX Wallet and MetaMask have not been tried.
- **Explorer pages.** The explorer blocks automated access. The URLs use the address in the official docs.
- **Firefox and Safari.** Only Chromium was available, including its Pixel 7 emulation.
- **Security.** There has been no independent audit of the site or the contract.

## Needs your action

1. **Deploy the contract.** Get test OKB from https://web3.okx.com/xlayer/faucet and follow the README, by browser or script.
2. **Deploy the site.** The README has steps for Vercel and for any Node.js host.
3. **Try it once with a real wallet** and follow the explorer link.

## Known limitations

- JavaScript cannot guarantee that keys are wiped from memory, and the library does not promise constant-time execution.
- Exported private keys are not encrypted. The interface warns about this each time.
- SLH-DSA signing takes seconds. It runs in a Web Worker, so the page stays responsive.
- On X Layer, SLH-DSA signs exactly 32 bytes, so the default is to sign a SHA-256 digest.
- Phones work for everything except recording onchain, unless the browser provides a wallet (for example, a wallet app's built-in browser). WalletConnect is left out because it would route traffic through a third party.
- Precompile gas costs are not final, and testnets can be reset.
- `pnpm audit` reports one moderate advisory for QRYPT, in `semver` under Next.js's image library, which QRYPT does not use. RADAR has its own separate advisories.

## Decisions worth knowing

- **RADAR was kept.** The repository already held a working product, so QRYPT is a separate app beside it. The shared files that changed are `package.json`, the lockfile and the root README. RADAR still type-checks and its web unit tests pass. Its worker tests need PostgreSQL and were not run.
- **No backend.** A signing API would have to receive private keys.
- **Chain calls go from the visitor's browser to the public RPC**, so there is no server to abuse, but the RPC operator sees the visitor's IP address.
