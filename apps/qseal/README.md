# Qseal

Post-quantum Bitcoin launchpad on Solana. Users launch memecoins on Pump.fun, paired with WBTC, and seal each one
with a hash-based (Winternitz, SHA-256) one-time signature generated in the browser. The seal fingerprint is written
on-chain in a Memo instruction inside the launch transaction.

## Run

```bash
pnpm install                      # from the repo root
cp apps/qseal/.env.example apps/qseal/.env.local
pnpm dev:qseal                    # http://localhost:3100
```

## Architecture

```
src/
  lib/seal.ts          WOTS (w=16, 67 chains) over SHA-256: keygen, sign, verify, certificates, memo format
  lib/launch.ts        Client pipeline: metadata upload → build create tx → append memo → sign (mint + wallet) → send → confirm
  lib/launches.ts      Launch records (localStorage, v1)
  lib/config.ts        RPC, $QSEAL mint, WBTC pair, program ids, limits
  app/api/ipfs         Hosts image + Pump.fun-style metadata JSON (Pinata IPFS if PINATA_JWT, else Vercel Blob)
  app/api/launch       Builds the unsigned Pump.fun create transaction via PumpPortal's local-tx API
  app/api/token-stats  $QSEAL market data from DexScreener; returns "unavailable" instead of estimating
  app/                 Pages: / · /launch · /launch/success · /token · /how-it-works · /about · /faq
  components/          LaunchForm, SealVisual, VerifyTool, TokenStats, wallet providers, layout
```

### Motion

`components/motion/` holds the motion primitives: `HashField` (canvas of climbing hex chains, pauses off-screen),
`HashRibbon` (a real SHA-256 chain from the Bitcoin genesis hash), `Scramble` (hex-decode text), `Reveal` (scroll-in),
`Spotlight` (cursor glow on `.spot` cards). `SealRosette` draws each seal as a medallion: 67-tooth rim, engraved fingerprint, the 67 chains (revealed
links plus verifier beads) and a guilloché core parameterised by the fingerprint bytes. `SealMark` is the logo
(also `app/icon.svg`),
`QDay` is the interactive Shor-vs-Grover illustration, and the launch form logs each real sealing step as it runs.
Everything respects `prefers-reduced-motion`.

Keys never leave the browser. The seal secret is wiped right after its single signature; the mint keypair lives in
memory until the launch transaction is signed. The server only relays public data.

### What the seal commits to

`name, symbol, description, imageSha256, pair, pairMint, creator, mint, sealedAt` as canonical JSON. Editing any field
after sealing disables Launch until the seal is regenerated.

On-chain memo: `qseal:v1:fp=<fingerprint>:digest=<commitment digest>:pair=WBTC`. The fingerprint is also appended to
the token's metadata description.

## WBTC pairing — current limitation

Pump.fun's bonding curve is quoted in SOL. Qseal records WBTC as the pair in the sealed commitment, the metadata and
the memo, but the coin trades against SOL on the curve. When a WBTC-quoted pool is available, only `/api/launch`
(and `buildCreateTx` in `lib/launch.ts`) change; sealing, memo and signing stay as they are.

## Configuration

See `.env.example`. Set `NEXT_PUBLIC_QSEAL_MINT` when $QSEAL is live, and use a dedicated RPC in production
(`NEXT_PUBLIC_SOLANA_RPC`); the public mainnet endpoint is rate limited.

## Tests

```bash
pnpm --filter @qseal/web test                      # seal unit tests
pnpm --filter @qseal/web start &                   # then:
QSEAL_LIVE=1 pnpm --filter @qseal/web test         # builds a real unsigned create tx, appends memo, signs; sends nothing
```

## Roadmap

- Public index of Qsealed coins (scan Memo program transactions for the `qseal:v1` prefix)
- Direct Anchor client for the Pump.fun program instead of the PumpPortal builder
- WBTC-quoted pool once supported
- SHRINCS-style stateless fallback (SPHINCS+/SLH-DSA) for creators who want a reusable key
