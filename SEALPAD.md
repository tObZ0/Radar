# Sealpad

A launchpad for Solana coins whose launch terms carry a post-quantum (ML-DSA-44) signature and whose
contract address ends with that signature's fingerprint. It shares this repository with RADAR but
no code.

| Path | Contents |
| --- | --- |
| `packages/sealpad-core` | Record format, signing, fingerprint, the five checks, chain reader, risk flags. [SPEC.md](packages/sealpad-core/SPEC.md) is the fixed format |
| `packages/sealpad-grind` | Address search in Rust. Builds to the browser's wasm and to a faster command-line helper |
| `apps/sealpad` | The website (Next.js) |

## Run it

```bash
pnpm install
cp apps/sealpad/.env.example apps/sealpad/.env.local
pnpm --filter @sealpad/web dev          # http://localhost:3100
```

Tests: `pnpm --filter @sealpad/core test`, `pnpm --filter @sealpad/web test`,
`pnpm --filter @sealpad/web test:e2e`, and `cargo test --release` in `packages/sealpad-grind`.
After changing the Rust code run `packages/sealpad-grind/build-wasm.sh`; the built wasm is committed so
that the site builds without Rust.

## Address search

The same search serves the browser and the helper. It looks for `±(A + k·B)`, where only the creator's
browser knows the secret behind the public point `A`, so a worker or a rented machine can search
without being able to take the address. On a 4-thread 2.3 GHz Xeon the browser build tests about
9.4 million addresses per second per thread and the helper about 93 million on all four. Six
characters take 38 billion tries on average: about 9 minutes with 8 browser threads or 7 minutes with the
helper, and being luck, one search in twenty takes three times the average.

## Decisions on the open questions

These are defaults that can be changed, not final product decisions.

* **Using Hewn's launch flow.** Not settled. Sealpad runs its own search and launches on pump.fun and Meteora
  directly. The search takes a public point and an ending and returns a result code, so a Hewn search
  could replace it in `apps/sealpad/src/components/launch/address-step.tsx` if Hewn agrees.
* **Wallet statement.** Yes, on by default, and it names the contract address as well as the key. Without it
  anyone could make a key and name someone else's wallet, or reuse a published record on a second address with the same ending.
  The Signer step says whether a coin is tied.
* **Storage.** Records are stored by the site (Postgres, or files locally) and can be downloaded by anyone.
  The creator gets the same file, so a record can still be checked if the site is gone. The SHA-256 of the
  record is in the token metadata. Permanent storage such as Arweave can be added behind
  `apps/sealpad/src/server/store.ts`.

## Changing the design

Nothing visual is decided. Colours, fonts and spacing are in `apps/sealpad/src/styles/tokens.css`; structure is in
`layout.css` beside it. The logo slot is `apps/sealpad/src/components/logo.tsx`.

## Going to mainnet

Launching is devnet-only until `NEXT_PUBLIC_SEALPAD_NETWORK=mainnet` **and**
`NEXT_PUBLIC_SEALPAD_MAINNET_LAUNCH=enabled`. Before setting them:

1. Launch on devnet on both venues and get `seal: valid`. The wallet file is a Solana CLI keypair holding at
   least 0.05 devnet SOL from https://faucet.solana.com:
   ```bash
   pnpm --filter @sealpad/web rehearse --payer key.json --venue pump.fun
   pnpm --filter @sealpad/web rehearse --payer key.json --venue meteora
   ```
2. Launch once from the site on devnet with a real browser wallet.
3. Review the Meteora curve settings in `apps/sealpad/src/lib/meteora-defaults.ts` and `launch.ts`.
4. Set `SEALPAD_DATABASE_URL`, `SEALPAD_URL` and a private `SEALPAD_RPC_MAINNET`. Public mainnet RPC refuses
   holder lists, which leaves the Top holders flag at Not checked.
5. Put rate limits on `/api` at the host. The app has none of its own.

## Status

STATUS_PLACEHOLDER
