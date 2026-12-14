# Data sources, methodology and limitations

## Sources

| Data | Source | When unavailable |
| --- | --- | --- |
| Blocks and transactions | Bitcoin Core RPC (`BITCOIN_RPC_URL`, needs `txindex=1`) or Esplora (`ESPLORA_URL`, default mempool.space) | The index stops advancing; the status page shows the lag and the last error. |
| Rune state | Computed by this platform's indexer from blocks | — |
| Market prices | Magic Eden Runes API (`MARKET_PROVIDER=magiceden`, optional `MAGICEDEN_API_KEY`) | Prices and market caps show as unavailable with the provider's error. Nothing is estimated. |
| BTC/USD | mempool.space price endpoint | USD values are omitted. |
| Supply cross-check | ord server (`ORD_URL`, optional) | Skipped and reported on the status page. |
| AI answers | Claude API (`ANTHROPIC_API_KEY`) | The analyst reports itself as unavailable; every other page still works. |

## Methodology

**Holders** are distinct owners with a positive balance. Outputs whose script is not a standard address are grouped as `script:<hex>` and labelled as scripts, not wallets.

**Volume** is the sum of rune amounts moved in transfer transactions within the window. Mints and etchings are counted separately. Volume is in rune units, never priced unless a market quote exists.

**Trending** compares transactions in the latest 24h of indexed blocks with the 24h before.

**Wallet labels** are deterministic rules. Thresholds are in `packages/intel/src/classify.ts` (`RULES`) and are shown in the UI next to each label.

| Label | Rule |
| --- | --- |
| Whale | ≥1% of circulating supply of a rune with ≥10 holders, or a top-10 holder of a rune with ≥50 holders |
| Early Buyer | First received a rune within 144 blocks of its etching, or was among its first 50 receivers. Only evaluable for runes fully covered by the index. |
| Accumulator | ≥3 inbound transactions and ≥50% position growth (or built from zero) over 30 days |
| Distributor | ≥2 outbound transactions and a net outflow of ≥25% of the position over 30 days |
| Active Trader | ≥10 rune transactions in 7 days, with both inflows and outflows |
| Long-term Holder | A position with no outflows for ≥30 days |
| New Market Participant | First rune activity within the last 7 days, with ≥7 days of earlier coverage showing none |

When index coverage is too short to test a rule, the label is listed as *not evaluable* with the reason. It is not silently treated as false.

**Smart money and whale feeds** only consider runes with at least 10 holders, so a rune creator moving their own single-holder supply does not show up as whale activity.

**Flows and the flow graph** show rune movements between owners as recorded onchain. The platform makes no claims about who controls an address, and it never merges addresses into "entities".

## Known limitations

- **Window mode is partial.** For runes etched before the window, supply, holders and balances reflect only the indexed blocks. These runes are flagged *partial coverage* everywhere, and timing-based labels are not evaluated for them. Use `INDEX_MODE=full` for exact figures. A full index from block 840000 needs either a local Bitcoin Core node or a lot of time on a public Esplora API.
- **Market data depends on Magic Eden.** Its public API is rate-limited and has returned HTTP 503 without a key during development. In that case, prices show as unavailable.
- **The email alert channel is not implemented.** Rules can store it, but deliveries are recorded as `SKIPPED` with the reason. In-app, webhook and Telegram delivery are implemented.
- **Telegram** needs `TELEGRAM_BOT_TOKEN` on the server, and each user needs a chat id in Settings.
- **The AI analyst needs `ANTHROPIC_API_KEY`.** Answers are limited to what the 18 tools can retrieve; questions outside the index are answered as unavailable.
- **Mempool** (unconfirmed) rune activity is not indexed. Everything is based on confirmed blocks.
