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
- **Simulated:** the chain (`SimChain`), the Lightning wallet (`SimLightning`, whose invoices start with `lnsim` so they can't be paid by mistake) and holder signatures (`verifyHolder` accepts anything in sim mode).
- **To go live:** swap in an LND or CLN adapter for `createInvoice` and settlement, a Runes indexer (ord, or an indexer API) for balances and etchings, and a BIP-322 verifier for `verifyHolder`. Commit/reveal transactions are built by the etcher's wallet from the `runestone`, `commitment` and `inscription.envelope` that `/api/etch` returns.

## Run it

```bash
cd sigil && node server.js          # http://localhost:8402, seeded simulation altar
```

```bash
cd sigil && npm test                # protocol, 402 flow, mana and MCP tests (node:test, no deps)
```

Oracle spells answer through Claude when credentials are present (`npm install` adds the optional `@anthropic-ai/sdk`; then `ant auth login`, or set `ANTHROPIC_API_KEY`). Without credentials they reply offline.

```bash
curl -i localhost:8402/s/BLOCKOMENS                                   # → 402 + L402 challenge
curl -s -XPOST localhost:8402/api/pay -d '{"invoice":"lnsim…"}'       # sim wallet → preimage
curl -s localhost:8402/s/BLOCKOMENS -H 'Authorization: L402 <macaroon>:<preimage>'
```

`public/` also runs on its own as a static page. If no server answers, the same `Altar` runs inside the browser.

## Layout

```
public/lib/runes.js   Runes protocol primitives
public/lib/l402.js    macaroons, L402 verification, simulated Lightning
public/lib/altar.js   spells, mana, pricing, splits, HTTP + MCP router (Web Request/Response)
public/app.js         the altar UI (stone preview, 402 console, spells, echoes)
server.js             Node HTTP adapter + optional Claude oracle
test/                 node:test suite
```
