import { Link } from "react-router-dom";
import { Empty, ErrorNote, Loading, NotDeployed, useIsLive } from "../components/common";
import { useKnots, useToken, type KnotView } from "../hooks/data";
import { formatAmount, formatShare, shortHex } from "../lib/math";

function KnotRow({ knot }: { knot: KnotView }) {
  const a = useToken(knot.tokenA).data;
  const b = useToken(knot.tokenB).data;
  return (
    <tr>
      <td><Link to={`/knots/${knot.knot}`}>{a?.symbol ?? shortHex(knot.tokenA)} → {b?.symbol ?? shortHex(knot.tokenB)}</Link></td>
      <td>{a?.symbol ?? "…"} <code>{shortHex(knot.tokenA)}</code></td>
      <td>{b?.symbol ?? "…"} <code>{shortHex(knot.tokenB)}</code></td>
      <td>{formatShare(knot.feeShareBps)}</td>
      <td>{formatAmount(knot.totals.ethMoved, 18)} ETH</td>
      <td>{b ? `${formatAmount(knot.totals.tokenBBought, b.decimals)} ${b.symbol}` : "…"}</td>
      <td>{formatAmount(knot.totals.volumeEth, 18)} ETH</td>
    </tr>
  );
}

function KnotTable() {
  const q = useKnots();
  if (q.isPending) return <Loading what="knots" />;
  if (q.error && !q.data) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  const knots = q.data.pages.flatMap((p) => p.knots);
  if (!knots.length) return <Empty><p>No knots yet.</p><p><Link to="/create">Create the first one</Link></p></Empty>;
  return (
    <>
      {q.error && <ErrorNote error={q.error} retry={() => q.refetch()} />}
      <p>{q.data.pages[0].count.toString()} live</p>
      <div className="scroll">
        <table>
          <thead>
            <tr><th>Knot</th><th>Token A</th><th>Token B</th><th>Fee share</th><th>Value moved</th><th>Added to pool B</th><th>Volume</th></tr>
          </thead>
          <tbody>{knots.map((k) => <KnotRow key={k.knot} knot={k} />)}</tbody>
        </table>
      </div>
      {q.hasNextPage && <button type="button" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Show more</button>}
    </>
  );
}

export function KnotsPage() {
  const live = useIsLive();
  return (
    <>
      <h1>Knots</h1>
      <p>Each knot ties two pools together. A share of every swap fee in the first pool buys the second token and becomes liquidity in the second pool.</p>
      {live ? <KnotTable /> : <NotDeployed />}
    </>
  );
}
