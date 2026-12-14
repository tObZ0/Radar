# Sealpay

**Money that arrives like a letter.** Seal SOL, USDC, ETH or BTC in an envelope, on Solana, Base or Bitcoin, send the link to anyone, by email or any chat. They break the wax seal and the money moves to their wallet. No account to receive, no app, nothing held by Sealpay.

## How it works

1. **Seal.** The sender's browser creates a one-time Solana wallet (the envelope). The sender's own wallet funds it: the amount, plus a small reserve so the recipient pays no fees (for USDC, also the cost of their token account; whatever is left goes to them).
2. **Send.** The envelope's 32-byte key lives only in the link, after the `#`. Browsers never send that part to any server, and the site sets `Referrer-Policy: no-referrer`.
3. **Open.** The recipient's browser reads the key from the link, signs a transfer out of the envelope into the wallet they choose, and pays the fee from the envelope's reserve.
4. **Take back.** Until it's opened, the sender can return the money from **Sent** on the device they sealed it from (keys for sent envelopes are kept in that browser's localStorage).

Amounts, assets and "opened" status are always read from the chain, never from the link.

**Safety model:** a link is a bearer instrument, like cash in an envelope. Whoever has it can open it. The UI says this wherever links are shared.

## Group envelopes (Solana)

One link for a group: the first N people to open it (2 to 20) each get a share, either a random "lucky draw" split or equal amounts.

- A packet is N ordinary envelopes. Each share's key is `sha256("sealpay/packet/v1" ‖ master seed ‖ i)`, and the link carries only the master seed and N (`/open#p=…&n=…`).
- When sealing, the split is decided and every share is funded with its own amount, so amounts can't change afterwards. A large USDC packet is funded in two or three transactions (Solana's size limit); wallets that support it sign them all at once.
- Grabbing opens one random sealed share. If two people pick the same share at the same moment, the loser is detected within seconds and moved on to another share.
- "Who got what" and "N left" are read from the chain: share balances in one `getMultipleAccounts` call, and each opening transaction for its recipient and amount.
- One share per wallet is checked against the chain before each grab. Someone with the link and several wallets can still take more than one share, so a packet is for a group you trust, like handing out cash in a room.
- The sender can take back every unclaimed share from **Sent**.

## Timed envelopes

Pick "At a time I pick" and the link can't be opened before that moment, by anyone, including Sealpay. The envelope's key is encrypted to a future round of the [drand](https://drand.love) quicknet randomness beacon with [tlock](https://github.com/drand/tlock-js) (`/open#t=…&r=…`). Until the round is published the key does not exist anywhere but the sender's own **Sent** list (so take-back still works); after it, the open page fetches the round's signature, verifies it against the beacon's public key and decrypts. Works for single and group envelopes on every chain.

## Share cards

After sealing, opening, or a group being emptied, a 1200×630 card ("I caught 12 USDC", the sealed envelope, or a group recap) is drawn on a canvas in the browser. Nothing is uploaded; share, download or post on X.

## Base (Ethereum L2)

Same idea with a one-time Ethereum account (private key = the link's seed). The sender's own wallet (any EIP-6963 browser wallet: MetaMask, Coinbase, Rabby, Phantom…) funds it with USDC or ETH plus an ETH gas reserve sized from current fees (×6 headroom, minimum 0.00002 ETH). Opening signs the transfers from the envelope itself, so the recipient needs no ETH; they paste any address or pick their wallet. What's left of the reserve goes to them (a few cents can remain because Base's L1 data fee is only known within a margin). Take-back returns everything to the wallet that funded it. Links carry `c=base&a=USDC|ETH`.

## Bitcoin

The envelope is a one-time native SegWit (P2WPKH) address from the link's seed. Browsers have no common Bitcoin wallet API, so the sender pays it from any wallet with a BIP21 QR code or the address; the page seals as soon as the payment appears. The link unlocks after one confirmation, so an unconfirmed payment can't be pulled back once shared. Opening builds and signs a transaction moving every coin to the recipient's address (any type: bc1q, bc1p, 1…, 3…); the fee (the API's half-hour rate) comes out of the amount, so the recipient needs nothing. Minimum 0.0001 BTC. The sender gives a Bitcoin address for take-backs when sealing. Chain data and broadcasting use an Esplora API, mempool.space by default.

## Run

```sh
pnpm install
pnpm --filter @seal/web dev            # http://localhost:3100
```

| Variable | Default | |
|---|---|---|
| `NEXT_PUBLIC_SOLANA_CLUSTER` | `mainnet-beta` | `devnet` for test money (shows a banner) |
| `NEXT_PUBLIC_SOLANA_RPC` | public endpoint for the cluster | Use a dedicated RPC (Helius, Triton, …) in production; the public one is rate-limited |
| `NEXT_PUBLIC_USDC_MINT` | Circle's USDC for the cluster | Override for tests |
| `NEXT_PUBLIC_BASE_RPC` / `_CHAIN_ID` / `_USDC` | Base mainnet, Circle's USDC | Point at a local node for tests |
| `NEXT_PUBLIC_BTC_NETWORK` | `mainnet` | `signet` or `testnet` for test coins |
| `NEXT_PUBLIC_BTC_API` | mempool.space for the network | Any Esplora API |
| `APP_URL` | `http://localhost:3100` | Absolute URL for share images |

The site is fully static: no database and no server-side secrets.

## Test

```sh
pnpm --filter @seal/web test            # unit: amounts, links, group splits, timelock (fake beacon), Bitcoin signing
solana-test-validator --reset           # in another terminal
npx hardhat node                        # and another (chain 31337, port 8545)
pnpm --filter @seal/web test:localnet   # real transactions: Solana envelopes and groups, Base USDC/ETH envelopes, races, take-back
```
