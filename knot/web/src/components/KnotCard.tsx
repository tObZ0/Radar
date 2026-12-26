import { Link } from "react-router-dom";
import { useToken, type KnotView } from "../hooks/data";
import { formatAmount, formatShare, shortHex } from "../lib/math";
import { FeeBar, Tie } from "./Visuals";

export function KnotCard({ knot }: { knot: KnotView }) {
  const a = useToken(knot.tokenA).data;
  const b = useToken(knot.tokenB).data;
  return (
    <Link className="card knotcard" to={`/knots/${knot.knot}`}>
      <span className="knotcard-top">
        <Tie a={a?.symbol} b={b?.symbol} />
        <span className="pill pill-b">{formatShare(knot.feeShareBps)} fee share</span>
      </span>
      <strong className="knotcard-name">{a?.symbol ?? shortHex(knot.tokenA)} → {b?.symbol ?? shortHex(knot.tokenB)}</strong>
      <FeeBar share={knot.feeShareBps / 100} />
      <span className="knotcard-facts">
        <span><small>Value moved</small>{formatAmount(knot.totals.ethMoved, 18, 4)} ETH</span>
        <span><small>Added to pool B</small>{b ? `${formatAmount(knot.totals.tokenBBought, b.decimals, 4)} ${b.symbol}` : "…"}</span>
        <span><small>Volume</small>{formatAmount(knot.totals.volumeEth, 18, 4)} ETH</span>
      </span>
    </Link>
  );
}
