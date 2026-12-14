# Sealpay

**Money that arrives like a letter.** Seal SOL or USDC in an envelope, send the link to anyone, by email or any chat. They break the wax seal and the money moves to their wallet. No account to receive, no app, nothing held by Sealpay.

## How it works

1. **Seal.** The sender's browser creates a one-time Solana wallet (the envelope). The sender's own wallet funds it: the amount, plus a small reserve so the recipient pays no fees (for USDC, also the cost of their token account; whatever is left goes to them).
2. **Send.** The envelope's 32-byte key lives only in the link, after the `#`. Browsers never send that part to any server, and the site sets `Referrer-Policy: no-referrer`.
3. **Open.** The recipient's browser reads the key from the link, signs a transfer out of the envelope into the wallet they choose, and pays the fee from the envelope's reserve.
4. **Take back.** Until it's opened, the sender can return the money from **Sent** on the device they sealed it from (keys for sent envelopes are kept in that browser's localStorage).

Amounts, assets and "opened" status are always read from the chain, never from the link.

**Safety model:** a link is a bearer instrument, like cash in an envelope. Whoever has it can open it. The UI says this wherever links are shared.

## Red packets

One link for a group: the first N people to open it (2 to 20) each get a share, either a random "lucky draw" split or equal amounts.

- A packet is N ordinary envelopes. Each share's key is `sha256("sealpay/packet/v1" ‖ master seed ‖ i)`, and the link carries only the master seed and N (`/open#p=…&n=…`).
- When sealing, the split is decided and every share is funded with its own amount, so amounts can't change afterwards. A large USDC packet is funded in two or three transactions (Solana's size limit); wallets that support it sign them all at once.
- Grabbing opens one random sealed share. If two people pick the same share at the same moment, the loser is detected within seconds and moved on to another share.
- "Who got what" and "N left" are read from the chain: share balances in one `getMultipleAccounts` call, and each opening transaction for its recipient and amount.
- One share per wallet is checked against the chain before each grab. Someone with the link and several wallets can still take more than one share, so a packet is for a group you trust, like handing out cash in a room.
- The sender can take back every unclaimed share from **Sent**.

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
| `APP_URL` | `http://localhost:3100` | Absolute URL for share images |

The site is fully static: no database and no server-side secrets.

## Test

```sh
pnpm --filter @seal/web test            # unit: amounts, links, funding transactions
solana-test-validator --reset           # in another terminal
pnpm --filter @seal/web test:localnet   # real transactions: SOL and USDC envelopes, brand-new recipients, take-back
```
