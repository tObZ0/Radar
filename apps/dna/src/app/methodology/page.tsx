import { PageHeader } from "@/components/shell/page-header";

export const metadata = { title: "Methodology" };

const PIPE = [
  ["Validate", "Address format and EIP-55 checksum; ENS names resolved on Ethereum. Private keys, seed phrases and transaction hashes are rejected."],
  ["Detect network", "Nonce and balance probes on every configured network; the user picks when several are active."],
  ["Retrieve history", "Normal transactions, token transfers and internal transfers, paginated per provider with retries and fallback. If any stream is truncated, all streams are trimmed to the same window so the profile is internally consistent, and first activity becomes a lower bound."],
  ["Classify", "Each transaction is reduced to net per-asset deltas for the wallet. Swaps are transactions where the wallet both sent and received assets."],
  ["Expand relationships", "Direct counterparties ranked by interaction; the top few are fetched one level deep (bounded fan-out)."],
  ["Enrich prices", "USD value from the stablecoin leg, then the native leg × native price, then hourly market prices. Unpriced trades stay unpriced: they are excluded from USD totals and shown as such."],
  ["Trading metrics", "A FIFO lot ledger matches sells to buys, producing positions, realised PnL, holding times and exit styles."],
  ["Behavioral patterns", "Eight behaviour dimensions, six scores and rule-based labels, each with the transactions that support it."],
  ["Profile", "Stored with its generation time, data coverage, provider list and warnings. Raw history is cached separately from derived results."],
];

const SCORES = [
  ["Profitability", "Win rate (20%→0, 80%→100) 30%, median realised ROI (−50%→0, +100%→100) 25%, profit factor (0.5→0, 3→100) 25%, realised PnL ÷ capital deployed (−30%→0, +50%→100) 20%. Sample: closed positions with known cost."],
  ["Early Entry", "Share of entries within 14 days of the token's first recorded price 25%, share followed by ≥ +50% within 30 days 30%, early entries that were hits 25%, median 30-day change after entry 20%. Sample: evaluated entries."],
  ["Trading Discipline", "Buy-size stability 25%, holding losers shorter than winners 25%, gradual exits 15%, worst realised loss 20%, trade pacing 15%."],
  ["Wallet Consistency", "Stability of holding time 30% and position size 25% across windows (quarter, month, week or day, fitted to the observed span), repetition of the same exit style 25%, regular cadence 20%."],
  ["Accumulation", "Positions built with ≥ 3 buys over ≥ 24h 45%, average buys per position 35%, positions accumulated in the last 30 days 20%."],
  ["Activity", "Trades per week 30%, active-day ratio 20%, recency 30%, last-30-day trade rate vs prior 90 days 20% (only when the observed history is at least 120 days long)."],
];

export default function MethodologyPage() {
  return (
    <div className="max-w-4xl space-y-6 pb-10 text-[13px] leading-relaxed text-fg-2">
      <PageHeader title="Methodology" subtitle="How Wallet DNA turns public transactions into behavioural intelligence, and where its limits are." />
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Principles</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Every number is computed from the wallet&apos;s own transactions. Nothing is estimated from other wallets, and no activity is invented.</li>
          <li>Unavailable is not zero. When a value cannot be computed (no price, no closed positions) it is shown as unavailable with the reason.</li>
          <li>Every score, label and behaviour finding lists the transactions it relies on.</li>
          <li>Everything describes past behaviour in the analysed window. Nothing here predicts what a wallet will do.</li>
          <li>Demo data is synthetic, lives on its own network id, and is labelled on every screen where it appears.</li>
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Analysis pipeline</h2>
        <ol className="space-y-2">
          {PIPE.map(([k, v], i) => (
            <li key={k} className="grid grid-cols-[28px_150px_1fr] gap-2">
              <span className="num text-faint">{String(i + 1).padStart(2, "0")}</span>
              <span className="font-medium text-fg">{k}</span>
              <span className="text-muted">{v}</span>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Trades and positions</h2>
        <p className="text-muted">
          Stablecoins, the native asset and its wrapped form are the unit of account. Paying them for a token is a buy, receiving them for a token is a sell, and a token-for-token swap is recorded as a sell and a buy. A position opens on a buy (tokens that only arrive by plain transfer, such as airdrops, do not open positions) and closes when less than 0.0001% of its peak quantity remains. Sells are matched to buy lots first-in, first-out; lots that arrived by transfer have no cost basis, so PnL on them is unavailable rather than assumed. Exits are classed as single, gradual (two or more sells over at least six hours), partial or transfer.
        </p>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Scores (0–100)</h2>
        <p className="mb-2 text-muted">
          Each score is a weighted mean of normalised components; components without data are dropped and reported as reduced coverage. The result is shrunk toward 50 for small samples: <span className="mono text-fg-2">score = 50 + (raw − 50) · n / (n + k)</span>. Confidence is <em>insufficient</em> below a minimum sample (no score is shown), then low, medium (n ≥ 10, coverage ≥ 50%) or high (n ≥ 30, coverage ≥ 75%), capped at medium when history is partial.
        </p>
        <dl className="divide-y divide-line rounded-lg border border-line">
          {SCORES.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-4 py-2.5 md:grid-cols-[160px_1fr]">
              <dt className="font-medium text-fg">{k}</dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Labels</h2>
        <p className="text-muted">
          Labels are explicit rules over metrics, and a wallet can hold several. Each label shows the criteria it met. <span className="text-fg-2">Smart Money Candidate</span> requires at least ten closed positions with known PnL, a win rate of at least 55%, a Profitability score of at least 65 and at least five early entries that were hits. One good trade can never qualify a wallet, and the label is a candidate flag for further research, not a verdict.
        </p>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Relationships</h2>
        <p className="text-muted">
          <span className="text-fg-2">Observed</span> links come from the wallet&apos;s own transactions: direct transfers (excluding swap and wrap legs), its funding source (earliest inbound native transfer) and wallets it funded. <span className="text-violet">Inferred</span> links come from patterns among the expanded neighbours: a shared funder, overlapping counterparties (Jaccard similarity), buying the same token within an hour on at least two occasions, and shared tokens. Exchanges and bridges fund many unrelated wallets, so no link is proof of common ownership.
        </p>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">AI explanations</h2>
        <p className="text-muted">
          Optional. Claude receives only a compact evidence pack of already-computed metrics, findings and transaction ids, and must cite an id for every paragraph. Paragraphs whose citations are missing or do not exist in the pack are removed before display. The deterministic engine remains the source of truth.
        </p>
      </section>
      <section>
        <h2 className="mb-2 text-[14px] font-medium text-fg">Known limitations</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>History depth is capped by plan (pages per stream). Very active wallets may be analysed over their most recent window only; this is flagged as partial history.</li>
          <li>Aggregator and multi-hop swaps are reduced to net deltas, so intermediate hops are not visible. Bridging, lending, LP positions and NFTs are not modelled as trades.</li>
          <li>Historical prices come from DefiLlama at hourly resolution and cover listed tokens only; long-tail tokens are often unpriced. Token &ldquo;age&rdquo; is measured from the first recorded price, not the deployment block.</li>
          <li>Volume change after entry comes from GeckoTerminal daily candles of the token&rsquo;s current top pool on the network (7 days from the entry day versus the 7 days before). Volume on other pools is not counted, and the metric is unavailable when the token has no pool, no volume before entry, or the entry is less than 7 days old.</li>
          <li>Internal transfers are unavailable on some explorers; native received from contracts may then be missing.</li>
          <li>Robinhood Chain has explorer support only; no historical price source covers it yet, so USD metrics there are unavailable.</li>
        </ul>
      </section>
    </div>
  );
}
