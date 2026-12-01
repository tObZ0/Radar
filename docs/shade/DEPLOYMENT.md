# SHADE — Deployment

SHADE is a Next.js app with **no backend, no database and no secrets**. All configuration is public (`NEXT_PUBLIC_*`) and inlined at build time. The browser talks only to the configured Elysium RPC.

## Vercel (recommended)

1. Import the repository and set **Root Directory** to `apps/shade`. `apps/shade/vercel.json` installs from the monorepo root and builds `@shade/app`.
2. Environment variables (Production). All are optional, and the defaults target Elysium mainnet:
   - `NEXT_PUBLIC_APP_URL`: the public origin, e.g. `https://shade.example`. Pay links, request and invoice links, and receipts are built from it. If it is unset, the current origin is used.
   - `NEXT_PUBLIC_ELYSIUM_RPC_URL`: set a dedicated **public** RPC endpoint for production traffic. Never use a URL that contains an API key: it ships to every browser. The CSP `connect-src` is derived from this value automatically.
   - Leave `NEXT_PUBLIC_ENABLE_TESTNET` unset unless you have deployed the contracts on the testnet and set its contract variables (see below).
3. Deploy. The build fails early with a readable message if any variable is malformed.

## Fly.io

`fly.shade.toml` and `.github/workflows/deploy-shade-fly.yml` deploy from GitHub Actions, so you need no local Docker or flyctl.

1. Create a token on your machine with `fly tokens create org`, or in the Fly dashboard under Tokens. Fly requires a payment method on the account.
2. In GitHub, go to **Settings → Secrets and variables → Actions** and add the secret `FLY_API_TOKEN`. Optionally add the variables `FLY_APP_NAME` (default `shade-elysium`; it must be globally unique on Fly) and `FLY_ORG` (default `personal`).
3. Push to `main`, or to the SHADE branch, or re-run the workflow. It creates the app if needed, builds `Dockerfile.shade` on Fly's remote builder with `NEXT_PUBLIC_APP_URL=https://<app>.fly.dev`, deploys, and smoke-tests the URL.

For a custom domain, run `fly certs add shade.example --app <app>` and set the `NEXT_PUBLIC_APP_URL` build arg to that domain in the workflow.

## Docker / self-hosting

```bash
docker build -f Dockerfile.shade -t shade \
  --build-arg NEXT_PUBLIC_APP_URL=https://shade.example .
docker run -p 3100:3100 shade
```

Serve it behind TLS. WebCrypto (`crypto.subtle`) and wallet extensions require a secure context.

## Pre-launch checklist

- [ ] `node scripts/shade/verify-elysium.mjs` passes against the RPC you configured. It checks the chain id, canonical bytecode for the announcer and registry, and deployment blocks.
- [ ] `pnpm shade:test` and `pnpm --filter @shade/app test:e2e` pass.
- [ ] `NEXT_PUBLIC_APP_URL` matches the production origin, and links generated in Receive open correctly.
- [ ] Response headers on `/` include the CSP with your RPC origin, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`.
- [ ] The landing page "Verify, don't trust" panel shows both contracts as **bytecode verified**.
- [ ] Send a small real payment end to end: pay link → scan → collect to a fresh wallet.
- [ ] The beta and unaudited notices remain visible. An independent audit is recommended before promoting large volumes.

## Elysium testnet

The canonical contracts are **not** deployed on Elysium testnet (chain 99801), as verified on 2026-12-01. To use it:

1. Deploy `ERC5564_ANNOUNCER_CREATION_BYTECODE` and `ERC6538_REGISTRY_CREATION_BYTECODE` from `packages/stealth/src/canonical-bytecode.ts`. This can be any plain contract creation; the constructors take no arguments.
2. Set `NEXT_PUBLIC_ENABLE_TESTNET=true`, `NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_ADDRESS`, `..._REGISTRY_ADDRESS` and both `..._START_BLOCK` values.
3. The app verifies the bytecode at runtime. Features stay disabled if the code is not canonical.

## Brand assets

`apps/shade/public/brand/` holds the vector mark (`shade-mark.svg`), the X/Twitter profile picture (`x-avatar.png` 400×400, `@2x` 800×800) and the header banner (`x-banner.png` 1500×500, `@2x` 3000×1000). Regenerate them with `node scripts/shade/render-social.cjs`.
