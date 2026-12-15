# SIGIL: etch a rune, summon an API

A Runes take on the "402 layer" idea. On Sigil, **the Bitcoin transaction that etches a rune also binds a spell**: a live HTTP 402 endpoint that AI agents, bots and developers pay per call in sats over Lightning (L402). People who **hold** the rune cast it for free, using **mana that refills every block**.

```
commit tx ──6 blocks──▶ reveal tx
                         ├─ OP_RETURN runestone     → etches WHISPERING•TIDES ᚹ (open mint)
                         └─ taproot witness
                              ├─ rune commitment    → anti-front-running, per the Runes protocol
                              └─ "sigil" inscription → { school, incantation, price, mana rule }
                                        │
                         altar indexer sees both ──▶ /s/WHISPERINGTIDES  +  MCP tool "whisperingtides"
```

## The mechanics

| Idea | How it works |
| --- | --- |
| **Spell schools** | `oracle` answers with a model steered by the etcher's prompt (the "incantation"). `scry` reads chain state: fee rate, tip, the *leyline* of the busiest spells. `omen` gives block-seeded randomness (a d20 and a lot), the same for everyone within a block. |
| **402 rite** | An unauthenticated call returns `402 Payment Required` with `WWW-Authenticate: L402 macaroon="…", invoice="…"`. Pay the invoice, then retry with `Authorization: L402 <macaroon>:<preimage>`. `?calls=N` buys a bundle of N calls (a "quiver") on one token. |
| **Mana** | Holding `manaPer` units of the rune gives 1 free call per block. Authenticate with `Authorization: Rune <address>` plus `X-Rune-Signature`, a BIP-322 signature over `sigil:<RUNE>:<tip>`. Mana refills when a new block arrives. |
| **Tidal pricing** | When an etcher turns on `tide`, the price rises with the mempool fee rate: `price × max(1, feeRate / 10)`. |
| **The hoard** | Each paid call splits 80% to the etcher, 15% to the holders' hoard and 5% to the altar. |
| **Name unlocks** | Names follow the real Runes schedule. At block 840,000 a name needed 13+ letters, and one more letter length unlocks every 17,500 blocks. |
| **MCP** | `POST /mcp` serves JSON-RPC (`initialize`, `tools/list`, `tools/call`). Every spell is a tool. If a tool call isn't paid, the response carries the L402 challenge in `_meta.l402`. |

## What is real and what is simulated

- **Real:** runestone encipher/decipher (ord-compatible tags, LEB128 varints, 520-byte pushes; `UNCOMMON•GOODS` → `2055900680524219742`), the rune name commitment, the name unlock schedule, the ord inscription envelope for the manifest, HMAC-chained macaroons with caveats, preimage/payment-hash checks, the HTTP 402 flow and the MCP endpoint.
- **Real when you connect a node:** Lightning. `SIGIL_LIGHTNING=lnd|cln|lnbits` issues real BOLT11 invoices and checks settlement (see below). The chain view then defaults to mainnet tip and fee rate from mempool.space.
- **Real on chain:** etching. `node etch.js` builds, signs and broadcasts the commit/reveal pair that etches the rune and inscribes its spell manifest in one reveal transaction (see "Etch on Bitcoin").
- **Real when you connect ord:** holder casts. Rune balances come from your own `ord` server (`ORD_URL`), and holders prove they control the address with a BIP-322 signature, checked with `bip322-js`. Without `ORD_URL`, a real-money altar turns holder casts off (`501 holders_unavailable`). In the browser-only simulation, invoices start with `lnsim` so they can't be paid by mistake.

## Run it

```bash
cd sigil && node server.js          # http://localhost:8402, seeded simulation altar
```

```bash
cd sigil && npm install && npm test   # protocol, 402, Lightning, persistence, ord + BIP-322 tests (node:test)
```

Oracle spells answer through Claude when credentials are present (`npm install` adds the optional `@anthropic-ai/sdk`; then `ant auth login`, or set `ANTHROPIC_API_KEY`). Without credentials they reply offline.

```bash
curl -i localhost:8402/s/BLOCKOMENS                                   # → 402 + L402 challenge
curl -s -XPOST localhost:8402/api/pay -d '{"invoice":"lnsim…"}'       # sim wallet → preimage
curl -s localhost:8402/s/BLOCKOMENS -H 'Authorization: L402 <macaroon>:<preimage>'
```

## Bill real sats

Pick one backend. In every case, give Sigil a key that can **only create and read invoices**. It never needs to spend.

```bash
# LND (REST). Use invoice.macaroon, not admin.macaroon.
SIGIL_LIGHTNING=lnd LND_REST_URL=https://127.0.0.1:8080 \
LND_MACAROON_PATH=~/.lnd/data/chain/bitcoin/mainnet/invoice.macaroon \
LND_TLS_CERT_PATH=~/.lnd/tls.cert \
SIGIL_ADMIN_TOKEN=$(openssl rand -hex 16) node server.js
```

```bash
# Core Lightning (clnrest plugin). Make a rune limited to invoices:
#   lightning-cli createrune restrictions='[["method=invoice","method=listinvoices"]]'
SIGIL_LIGHTNING=cln CLN_REST_URL=https://127.0.0.1:3010 CLN_RUNE=<rune> CLN_TLS_CERT_PATH=~/.lightning/bitcoin/ca.pem \
SIGIL_ADMIN_TOKEN=… node server.js
```

```bash
# LNbits (self-hosted or hosted). Use the wallet's Invoice/read key, never the Admin key.
SIGIL_LIGHTNING=lnbits LNBITS_URL=https://your-lnbits.example LNBITS_INVOICE_KEY=<invoice key> \
SIGIL_ADMIN_TOKEN=… node server.js
```

```bash
# Blink (blink.sv): a free hosted wallet, no node to run. Custodial: Blink holds the sats
# until you withdraw. In the Blink dashboard, create an API key with Read + Receive only.
SIGIL_LIGHTNING=blink BLINK_API_KEY=<key> node server.js
# Optional: BLINK_WALLET_ID (defaults to the account's BTC wallet), BLINK_API_URL
```

| Variable | Purpose |
| --- | --- |
| `SIGIL_DATA_DIR` | Where state lives (default `sigil/data/`, git-ignored). Back it up. |
| `SIGIL_ROOT_KEY` | Optional. Signs L402 macaroons; without it a key is generated once into `data/root.key`. |
| `SIGIL_ADMIN_TOKEN` | Required as `Authorization: Bearer …` to etch on your altar. Without it anyone can add spells, including oracle spells that spend your model credits. |
| `SIGIL_CHAIN` | `mempool` (default with a real node) or `sim`. `MEMPOOL_API` points at another mempool.space-compatible instance. |
| `SIGIL_SEED=0` | Start without the sample spells. |
| `ORD_URL` | Your ord server. Turns on holder casts with real balances and BIP-322 signatures. |

How payment works once the server is on a real node:
- **Machines** get the standard L402 challenge, pay the BOLT11 invoice with their own wallet, and retry with `Authorization: L402 <macaroon>:<preimage>`. The server checks `sha256(preimage)` against the hash inside the signed macaroon, so a paid call needs no round trip to the node.
- **People** see a QR code. The page polls `POST /api/settle {macaroon}`. Once the node reports the invoice settled, the server returns the preimage (LND, CLN, LNbits and Blink expose it) and the call goes through. Only the holder of the macaroon can collect it. If a backend doesn't share preimages, the page asks you to paste the one your wallet shows.
- Sats land in your node or wallet. The 80/15/5 split is bookkeeping in the altar for now; paying out the hoard is a later step.

## Free calls for real holders (self-hosted ord)

Run your own [ord](https://github.com/ordinals/ord) server. It's free and needs a synced Bitcoin Core node with `txindex=1`:

```bash
ord --index-runes --index-addresses server --http-port 8080
```

```bash
ORD_URL=http://127.0.0.1:8080 SIGIL_LIGHTNING=lnd … node server.js
```

How a holder casts:
1. `GET /api/balance?rune=RUNE&address=ADDR` returns the balance from ord, the free casts left this block, and the exact text to sign: `sigil:RUNE:<block height>`.
2. Sign that text with the holding address. BIP-322 covers taproot, segwit and nested segwit addresses (Sparrow, UniSat, Xverse, Bitcoin Core `signmessage` for legacy addresses). The altar page has a one-click **Sign with UniSat** button when that extension is installed.
3. Call the spell with `Authorization: Rune <address>` and `X-Rune-Signature: <base64 signature>`.

A signature stays valid for the block it names and the two before it, so a block landing mid-request doesn't break it. Older signatures are refused. Balances are read from ord in the rune's base units (ord's decimal string × 10^divisibility). Address lookups are cached for 15 seconds, so a holder who just sold has a short grace window. A rune that isn't etched on chain yet gives no free calls. If ord runs without `--index-runes --index-addresses`, the altar answers `502 indexer_unavailable` and says why.

### State survives restarts

Spells, the revenue ledger, holder balances and mana, recent echoes and every spent token are saved to `data/altar-<backend>.json`. There is one file per Lightning backend, so simulated spells never show up on a real-money altar. The file is written atomically (temp file, fsync, rename), never interleaves writes, and is readable only by its owner. A token's spend is saved **before** the spell runs, so a crash can't hand back a call that was already used. Records for expired tokens are dropped, because expired macaroons are refused anyway, so the file doesn't grow forever. A single process owns the file: don't run two servers on the same data directory.

Lightning support was tested against mock LND, CLN and LNbits servers that follow each API's format, not yet against a live node.

`public/` also runs on its own as a static page. If no server answers, the same `Altar` runs inside the browser.

## Etch on Bitcoin

`etch.js` turns a spell into the two transactions ord recognizes as an etching. It's free: you pay only the Bitcoin network fees, and nothing is custodial.

```bash
cd sigil && npm install
node etch.js plan --rune WHISPERING•TIDES --symbol ᚹ --school oracle \
  --prompt "You read the tides of the mempool." --price 21 --amount 1000 --cap 21000 \
  --to bc1p…your-taproot-address
```

1. **plan** makes a one-time key, derives the commit address, prices the reveal at the current half-hour fee rate (or `--fee-rate`), and saves everything to `data/etchings/<RUNE>.json` (private, git-ignored). It tells you exactly how many sats to send.
2. **Fund it** from any wallet: send that amount to the commit address.
3. **status** shows the commit's confirmations. ord ignores an etching whose commit has fewer than 6 confirmations when the reveal is mined, so the tool waits for 6.
4. **reveal** `--broadcast` signs the reveal locally, checks it against ord's rules on the raw bytes, and broadcasts it through mempool.space. Add `--altar https://your-altar` to bind the spell there (a chain altar binds once the reveal confirms; an off-chain altar takes `--admin-token`).
5. **bind** `--altar URL` binds a confirmed reveal on a chain altar, or paste the reveal txid into the site.
6. **recover** `--to ADDR --broadcast` sweeps the commit back by key path if you change your mind before revealing.

What the reveal contains:
- **Input:** the commit output, spent by script path with the tapscript `<one-time key> OP_CHECKSIG <envelope>`. The envelope is an ord inscription (`application/json`, metaprotocol `sigil`) holding the spell manifest. Its tag 13 holds the rune commitment, which is the push ord looks for.
- **Output 0:** your address. It receives the inscription (on its first sat), the premine, and any sats you sent above the plan.
- **Output 1:** the runestone (`OP_RETURN OP_13 …`). It etches the rune with turbo on and an open mint for 52,560 blocks, starting in the etching block.

Flags: `--network mainnet|testnet4|signet|regtest` (regtest needs `--api`), `--api URL` for any mempool.space-compatible API, `--postage` (default 10,000 sats), `--premine`, `--divisibility`, `--feed`, `--mana`, `--tide`, `--ord URL`, `--force`. Try it on signet or testnet4 before mainnet.

Safety notes:
- The plan file can spend the commit. Keep it until the reveal confirms, and never commit it to git.
- With `--ord URL` (or `ORD_URL` set), `plan` refuses a name your ord server already shows as etched. Without ord it can't check, and a name can still be taken by someone else's reveal before yours confirms.
- Tested with independent BIP-341 signature checks, byte-level envelope parsing, and a full plan → fund → wait → reveal → bind run against a mock mempool API. It has not been broadcast on a public network yet.

## Run a mainnet altar

`SIGIL_NETWORK=mainnet` (or `testnet4`, `signet`) turns off everything simulated:

- Block height and fees come from mempool.space. No sample spells, no mint button, no sim wallet.
- Spells come only from Bitcoin. `POST /api/bind {"txid": "<reveal txid>"}` reads the confirmed reveal, decodes the runestone and the inscribed `sigil` manifest, rebuilds both from the manifest and requires byte equality, and checks the taproot script-path spend, the name commitment, the 6-block commit age and the name length at that height. Anyone can submit a txid; the spell is whatever the transaction says. `POST /api/etch` answers 405. With `ORD_URL` it also confirms with ord that this reveal is the rune's etching. Without ord, a name someone else etched earlier cannot be detected from the transaction alone.
- Paid calls answer `503 billing_offline` until `SIGIL_LIGHTNING` points at a node, and oracle spells answer `503 oracle_offline` without a model. A customer is never charged for something the altar can't deliver.

```bash
SIGIL_NETWORK=mainnet SIGIL_LIGHTNING=lnbits LNBITS_URL=… LNBITS_INVOICE_KEY=… node server.js
```

### On Vercel

`vercel.json` serves `public/` as the site and sends `/api/*`, `/s/*` and `/mcp` to one function (`api/altar.js`). Serverless instances share state through a **private** Vercel Blob store (`BLOB_READ_WRITE_TOKEN`, set when you connect the store to the project):
- Each L402 call, each mana use and each binding is claimed with a create-only key, so no two instances can spend the same token or bind the same rune twice.
- Spells, counters and echoes are one snapshot written with If-Match. On a conflict, this instance's changes are rebased onto the newer snapshot.
- The macaroon key is `SIGIL_ROOT_KEY`, or a random key created once in the store.

Project environment variables: `SIGIL_NETWORK=mainnet`. Then, to bill real sats, the free route is `SIGIL_LIGHTNING=blink` + `BLINK_API_KEY` (Read + Receive scopes). Or `SIGIL_LIGHTNING=lnbits` + `LNBITS_URL` + `LNBITS_INVOICE_KEY` (the invoice/read key, never the admin key), or the LND/CLN variables above. Add `ANTHROPIC_API_KEY` for oracle spells and `ORD_URL` for holder casts. Mark keys as Sensitive and redeploy after adding them.

## Layout

```
public/lib/runes.js   Runes protocol primitives
public/lib/l402.js    macaroons, L402 verification, simulated Lightning
public/lib/altar.js   spells, mana, pricing, splits, HTTP + MCP router (Web Request/Response)
public/app.js         the altar UI (stone preview, 402 console, spells, echoes)
server.js             Node HTTP adapter
make.js               env -> altar (simulation, or mainnet/testnet4/signet) + Claude oracle
chainbind.js          bind a spell from a confirmed reveal transaction
api/altar.js          Vercel function; blobstore.js holds its shared state
lightning.js          LND, Core Lightning, LNbits and Blink invoice backends
store.js              atomic JSON state file
indexer.js            ord rune balances + BIP-322 holder proofs
chain.js              mainnet tip and fee rate from a mempool.space API
reveal.js             commit/reveal/recovery transactions + ord-rule self-check
etch.js               CLI: plan, status, reveal, bind, recover
public/lib/vendor/    qrcode-generator 1.4.4 (MIT), for invoice QR codes
test/                 node:test suite
```
