# Sealpad

A launchpad for Solana coins whose launch terms carry a post-quantum signature that anyone can check: ML-DSA-44
always, and SLH-DSA-128s too if the creator wants it. It shares this repository with RADAR but
no code.

| Path | Contents |
| --- | --- |
| `packages/sealpad-core` | Record format, signing, the five checks, chain reader, risk flags. [SPEC.md](packages/sealpad-core/SPEC.md) is the fixed format |
| `apps/sealpad` | The website (Next.js) |

## Run it

```bash
pnpm install
cp apps/sealpad/.env.example apps/sealpad/.env.local
pnpm --filter @sealpad/web dev          # http://localhost:3100
```

Tests: `pnpm --filter @sealpad/core test`, `pnpm --filter @sealpad/web test`,
and `pnpm --filter @sealpad/web test:e2e`.

## Decisions on the open questions

These are defaults that can be changed, not final product decisions.

* **No address search.** Launching works as on Oathpad: the coin gets a fresh address at once, and the signed record names
  it in full. Earlier versions searched for an address ending in the signature's fingerprint. The full address in the
  record is a stronger link than six characters, but the address alone no longer shows that a coin has a seal.
* **Second signature is optional**, ticked by default. ML-DSA-44 rests on lattice problems and SLH-DSA-SHA2-128s only on
  SHA-256; both are finished NIST standards. When used, both must be valid. It makes the record file about 18 kB
  instead of 7 kB and adds about a second of signing.
* **Wallet statement is required.** The creator wallet names the key and the coin. Without it anyone could make a key and seal a
  stranger's coin, so the Signer step fails.
* **Hewn.** Hewn documents no API or partner terms (read on 2 January 2027), so its launch flow is not embedded. A creator
  can launch there and then seal the coin here: the Launch page reads it from Solana and accepts only the wallet that launched it.
* **Meteora settings** follow Oathpad's published ones: 1 billion supply, 79.5% sold on the curve, full at 197.4 SOL, all pool
  liquidity locked for good, and a 3% trade fee split 2.088% creator, 0.312% Sealpad, 0.6% Meteora.
  `NEXT_PUBLIC_SEALPAD_FEE_WALLET` receives Sealpad's share and its 13% of the locked liquidity's fees. While it is unset the creator gets that share.
* **Storage.** Records are stored by the site (Postgres, or files locally) and can be downloaded by anyone.
  The creator gets the same file, so a record can still be checked if the site is gone. The SHA-256 of the
  record is in the token metadata. Permanent storage such as Arweave can be added behind
  `apps/sealpad/src/server/store.ts`.

## Design

The layout follows the kind of page Oathpad has: a 3D hero, colour blocks, a card pile, tanks and a receipt. The artwork,
logo, colours and words are Sealpad's own. The receipt lets visitors try to fake an example coin; the real checks from
`@sealpad/core` catch it.

* `apps/sealpad/src/styles/tokens.css`: colours and font. `layout.css`: shared structure. `home.css`: the home page.
* `src/components/home/seal-shader.ts`: the 3D rocket with its wax seal, coins and smoke, one shader with its own colours. `seal-scene.tsx` puts
  the seal in the middle of its section's `[data-seal]` box.
* `public/example.json`: the signed example coin, made with the test key in the core package's vectors. It is not a real coin.
* `src/components/logo.tsx` and `src/app/icon.svg`: the logo.

The font is Instrument Sans (OFL), served by the site.

## Hosting

`.github/workflows/deploy-sealpad-fly.yml` puts the site on Fly.io (app name in `apps/sealpad/fly.toml`) when this
branch or `main` changes, using the repository secret `FLY_API_TOKEN`. Published records are files on the
`sealpad_data` volume, so keep it to one machine, or set `SEALPAD_DATABASE_URL`. The repository variable
`SEALPAD_FEE_WALLET` sets the fee wallet on the next deploy.

## Going to mainnet

Launching is devnet-only until `NEXT_PUBLIC_SEALPAD_NETWORK=mainnet` **and**
`NEXT_PUBLIC_SEALPAD_MAINNET_LAUNCH=enabled`. Both are in `apps/sealpad/fly.toml`.
`pnpm --filter @sealpad/web dry-run --venue pump.fun|meteora` simulates a launch on the real mainnet programs and runs
the five checks on the result, without SOL. Before setting them:

1. Launch on devnet on both venues and get `seal: valid`. The wallet file is a Solana CLI keypair holding at
   least 0.05 devnet SOL from https://faucet.solana.com:
   ```bash
   pnpm --filter @sealpad/web rehearse --payer key.json --venue pump.fun
   pnpm --filter @sealpad/web rehearse --payer key.json --venue meteora
   ```
2. Launch once from the site on devnet with a real browser wallet.
3. Set `NEXT_PUBLIC_SEALPAD_FEE_WALLET` and review `apps/sealpad/src/lib/meteora-defaults.ts`. They are fixed per coin at launch.
4. Set `SEALPAD_URL`, storage that is kept, and a private `SEALPAD_RPC_MAINNET` (on Fly, the repository secret of that
   name). Without it the site uses public mainnet RPC, which refuses holder lists and leaves the Top holders flag at Not checked.
5. Off Fly.io, put rate limits on `/api` at the host: the built-in ones (`src/middleware.ts`) need Fly's visitor address.

## Status

* **Done and tested:** signing (both schemes checked against NIST vectors and a second implementation), the spec, the
  five checks, every page, and publishing.
* **Launches** have been run against the real pump.fun and Meteora programs, cloned from devnet onto a
  local validator, and simulated against the live mainnet programs: both venues pass all five checks. On Meteora a 10 SOL buy split its fee exactly as above. Moving a full curve to its permanent pool has not been run.
* **Not done: a launch on devnet itself.** The devnet RPC faucet is closed and the web faucet does not serve automated
  agents, so a person has to fund a wallet and run step 1 above. Mainnet stays off until then.
