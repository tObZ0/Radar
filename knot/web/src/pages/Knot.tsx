import { useEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Empty, ErrorNote, Facts, Hex, Loading, NotDeployed, useIsLive } from "../components/common";
import { FeeBar, PageHead, Stat, TokenDot } from "../components/Visuals";
import { LiquidityPanel } from "../components/Liquidity";
import { toAddress } from "../components/TokenField";
import { useHistory, useKnot, useToken, type KnotView, type PoolView, type Token } from "../hooks/data";
import { depth, formatAmount, formatPips, formatShare, shortHex, tokensPerEth } from "../lib/math";

function PoolBox({ title, pool, token, note }: { title: string; pool: PoolView; token: Token; note: string }) {
  const d = depth(pool.liquidity, pool.sqrtPriceX96);
  return (
    <section className={`card side-${title === "Pool A" ? "a" : "b"}`} aria-label={title}>
      <h3><TokenDot symbol={token.symbol} side={title === "Pool A" ? "a" : "b"} /> {title}: ETH / {token.symbol}</h3>
      <Facts rows={[
        ["Token", <Hex kind="address" value={token.address} />],
        ["Price", `1 ETH = ${formatAmount(tokensPerEth(pool.sqrtPriceX96), token.decimals)} ${token.symbol}`],
        ["Depth at this price", pool.liquidity === 0n ? "No liquidity" : `${formatAmount(d.eth, 18)} ETH + ${formatAmount(d.token, token.decimals)} ${token.symbol}`],
        ["Pool id", <code title={pool.id}>{shortHex(pool.id)}</code>],
      ]} />
      <p><small>{note}</small></p>
    </section>
  );
}

function History({ knot, b }: { knot: KnotView; b: Token }) {
  const q = useHistory(knot.knot, knot.lastEventBlock);
  if (knot.lastEventBlock === 0n) return <Empty><p>No fees have crossed yet. The first swap in pool A will appear here.</p></Empty>;
  if (q.isPending) return <Loading what="history" />;
  if (q.error && !q.data) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  return (
    <>
      <div className="scroll">
        <table>
          <thead><tr><th>Time</th><th>Swap size</th><th>Fee taken</th><th>ETH spent</th><th>Added to pool B</th><th>Transaction</th></tr></thead>
          <tbody>
            {q.data.pages.flatMap((p) => p.items).map((c) => (
              <tr key={`${c.hash}-${c.logIndex}`}>
                <td>{new Date(Number(c.time) * 1000).toLocaleString()}</td>
                <td>{formatAmount(c.swapSize, 18)} ETH</td>
                <td>{formatAmount(c.feeTaken, 18)} ETH</td>
                {c.kind === "crossed" ? (
                  <><td>{formatAmount(c.ethSpent, 18)} ETH</td><td>{formatAmount(c.amountBought, b.decimals)} {b.symbol}</td></>
                ) : <td colSpan={2}>Held for the next crossing</td>}
                <td><Hex kind="tx" value={c.hash} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {q.isFetchNextPageError && <ErrorNote error={q.error} />}
      {q.hasNextPage && <button type="button" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? "Loading…" : "Show older"}</button>}
    </>
  );
}

function Detail({ knot }: { knot: KnotView }) {
  const { hash } = useLocation();
  const qa = useToken(knot.tokenA);
  const qb = useToken(knot.tokenB);
  const ready = !!qa.data && !!qb.data;
  // The section only exists once the data has loaded, so the browser cannot scroll to it itself.
  useEffect(() => {
    if (ready && hash === "#liquidity") document.getElementById("liquidity")?.scrollIntoView();
  }, [ready, hash]);
  const failed = qa.error ? qa : qb.error ? qb : undefined;
  if (failed) return <ErrorNote error={failed.error} retry={() => failed.refetch()} />;
  if (!qa.data || !qb.data) return <Loading what="tokens" />;
  const a = qa.data;
  const b = qb.data;
  const t = knot.totals;
  return (
    <>
      <PageHead title={<>{a.symbol} → {b.symbol}</>} aside={<Link className="button" to={`/swap?knot=${knot.knot}`}>Swap through this knot</Link>}>{formatShare(knot.feeShareBps)} of every swap fee in the ETH / {a.symbol} pool buys {b.symbol} and becomes liquidity in the ETH / {b.symbol} pool.</PageHead>

      <div className="stats">
        <Stat side="b" label="Value moved across" value={`${formatAmount(t.ethMoved, 18)} ETH`} note={`in ${t.crossings} crossings`} />
        <Stat side="b" label="Added to pool B" value={`${formatAmount(t.tokenBBought, b.decimals)} ${b.symbol}`} note="Permanent liquidity" />
        <Stat side="a" label="Volume in pool A" value={`${formatAmount(t.volumeEth, 18)} ETH`} note={`in ${t.swaps} swaps`} />
        <Stat label="Fee share" value={formatShare(knot.feeShareBps)} note={<FeeBar share={knot.feeShareBps / 100} />} />
      </div>

      <h2>Pools</h2>
      <div className="columns">
        <PoolBox title="Pool A" pool={knot.poolA} token={a} note="Uses the KNOT hook. Swaps here feed pool B." />
        <PoolBox title="Pool B" pool={knot.poolB} token={b} note={`Standard Uniswap v4 pool, ${formatPips(knot.poolB.key.fee)} fee. Crossed liquidity starts just below the current price, and becomes active as people buy ${b.symbol}.`} />
      </div>

      <h2>Fees that crossed</h2>
      <History knot={knot} b={b} />

      <h2>Details</h2>
      <div className="card"><Facts rows={[
        ["Swap fee in pool A", `${formatPips(knot.swapFee)} (${formatPips(knot.lpFee)} to its liquidity providers, ${formatPips(knot.crossFee)} crosses)`],
        ["The knot's liquidity in pool B now", `${formatAmount(knot.ownedEth, 18)} ETH + ${formatAmount(knot.ownedTokenB, b.decimals)} ${b.symbol}`],
        ["Waiting to cross", `${formatAmount(knot.heldEth, 18)} ETH`],
        ["Created", `${new Date(Number(knot.createdAt) * 1000).toLocaleString()} (block ${knot.createdBlock})`],
        ["Creator", <Hex kind="address" value={knot.creator} />],
        ["Hook", <Hex kind="address" value={knot.knot} />],
      ]} /></div>

      <h2 id="liquidity">Provide liquidity</h2>
      <div className="columns">
        <LiquidityPanel name="pool A" pool={knot.poolA} token={a} />
        <LiquidityPanel name="pool B" pool={knot.poolB} token={b} />
      </div>
    </>
  );
}

export function KnotPage() {
  return <div className="wrap page"><KnotBody /></div>;
}

function KnotBody() {
  const live = useIsLive();
  const address = toAddress(useParams().address ?? "");
  const q = useKnot(live ? address : undefined);
  if (!live) return <><h1>Knot</h1><NotDeployed /></>;
  if (!address) return <><h1>Knot</h1><Empty><p>This is not a valid address.</p></Empty></>;
  if (q.isPending) return <Loading what="knot" />;
  if (!q.data) return <><h1>Knot</h1><ErrorNote error={q.error} retry={() => q.refetch()} /></>;
  return <>{q.error && <ErrorNote error={q.error} retry={() => q.refetch()} />}<Detail knot={q.data} /></>;
}
