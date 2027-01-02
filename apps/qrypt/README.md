# QRYPT

Making post-quantum security usable. Generate, sign and verify ML-DSA-65 and SLH-DSA-SHA2-128s signatures in the browser, and check them on X Layer Testnet.

There is no backend, database or account. See [REPORT.md](REPORT.md) for what has and has not been verified.

## Run it

Needs Node.js 22.18 or later and pnpm. From the repository root:

```bash
pnpm install --filter @qrypt/web --filter xlayer-pqc
pnpm dev:qrypt            # http://localhost:3100
```

No configuration is required. Optional settings are in [.env.example](.env.example).

## Layout

```
contracts/QryptVerifier.sol   Solidity wrapper around the X Layer precompiles
examples/                     Code shown in the docs; the tests run or compile every file
scripts/                      Contract build and deployment, generated files
src/app/                      Pages: /, /lab, /xlayer, /docs, /security
src/lib/pqc/                  Encodings, payloads, key files, Web Worker
src/lib/xlayer/               Network config, precompile calls, contract helpers
src/middleware.ts             Content Security Policy
test/                         Unit, contract and live-network tests
e2e/                          Browser tests
../../packages/xlayer-pqc     Official OKX SDK, vendored because it is not on npm
```

`src/lib/xlayer/verifier-artifact.ts` and `src/lib/examples.ts` are generated. After editing a contract or an example, run `pnpm contracts:build` or `pnpm examples:build`.

## Test

From this directory:

```bash
pnpm typecheck && pnpm lint && pnpm check:generated
pnpm test                     # unit, NIST SLH-DSA vectors, contract on a local EVM
pnpm --filter xlayer-pqc test # OKX's own suite: NIST ML-DSA vectors and Wycheproof
pnpm build && pnpm test:e2e   # browser tests against the production build
pnpm test:live                # read-only, against the real X Layer networks
LIVE_RPC=1 pnpm test:e2e live # the site in a browser against the real testnet
```

If Chromium is already installed, set `PW_CHROMIUM_PATH` to it. Otherwise run `pnpm exec playwright install chromium` once.

The local EVM emulates the precompiles with the OKX SDK. It is a test tool, not X Layer; the live tests cover the real network.

## Deploy the contract (testnet)

Either open `/xlayer/record`, connect a wallet holding test OKB and press **Deploy QryptVerifier to testnet**, or use a throwaway key:

```bash
DEPLOYER_PRIVATE_KEY=0x... pnpm contracts:deploy
```

The script refuses any chain other than 1952. After deploying, it checks the contract with one valid and one altered signature, then prints the address. Set that as `NEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS` and rebuild, so that all visitors share it.

## Deploy the site

On Vercel, create a project from this repository with **Root Directory** set to `apps/qrypt`. The Next.js defaults work. Add variables from `.env.example` only if you need them.

On Fly.io, from the repository root (app name and size are in `apps/qrypt/fly.toml`):

```bash
flyctl deploy . --config apps/qrypt/fly.toml --dockerfile apps/qrypt/Dockerfile --remote-only --ha=false
```

On any Node.js host:

```bash
pnpm --filter @qrypt/web build
pnpm --filter @qrypt/web start   # port 3100, behind HTTPS
```

Before launch:

- Serve it over HTTPS. Browsers disable clipboard access and the HSTS header has no effect without it.
- Do not add analytics or third-party scripts. The CSP blocks them, and the security page promises there are none.
- If you change the RPC endpoints, rebuild. They are compiled in, and the CSP allows only those hosts.
- It cannot be a static export: each page response carries its own CSP nonce.
