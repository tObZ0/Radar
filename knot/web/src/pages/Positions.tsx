import { Link } from "react-router-dom";
import { useAccount } from "wagmi";
import { Empty, ErrorNote, Loading, NotDeployed, useIsLive } from "../components/common";
import { PageHead, TokenDot } from "../components/Visuals";
import { RequireWallet } from "../components/Wallet";
import { usePositions, useToken, type Position } from "../hooks/data";
import { depth, formatAmount } from "../lib/math";

function PositionCard({ position }: { position: Position }) {
  const token = useToken(position.pool.key.currency1).data;
  const d = depth(position.liquidity, position.pool.sqrtPriceX96);
  return (
    <Link className={`card position side-${position.side}`} to={`/knots/${position.knot}#liquidity`}>
      <TokenDot symbol={token?.symbol} side={position.side} />
      <span><strong>ETH / {token?.symbol ?? "…"}</strong><small>{position.side === "a" ? "First pool of a knot" : "Second pool, standard Uniswap v4"}</small></span>
      <span className="position-amount">{formatAmount(d.eth, 18)} ETH{token && <small>+ {formatAmount(d.token, token.decimals)} {token.symbol}</small>}</span>
    </Link>
  );
}

function List() {
  const { address } = useAccount();
  const q = usePositions(address);
  if (q.isPending) return <Loading what="your liquidity" />;
  if (q.error && !q.data) return <ErrorNote error={q.error} retry={() => q.refetch()} />;
  if (!q.data.positions.length) {
    return <Empty><p>You have not added liquidity to any knot.</p><p><Link to="/knots">Find a knot to support</Link></p></Empty>;
  }
  return (
    <>
      <div className="stack">{q.data.positions.map((p) => <PositionCard key={p.pool.id} position={p} />)}</div>
      <p><small>Amounts are before fees earned. Open a position to add or remove.{q.data.truncated && " Only the newest 100 knots were checked."}</small></p>
    </>
  );
}

export function PositionsPage() {
  const live = useIsLive();
  return (
    <div className="wrap page prose">
      <PageHead title="My liquidity">What you have added to knotted pools through this site.</PageHead>
      {live ? <RequireWallet message="Connect a wallet to see your liquidity."><List /></RequireWallet> : <NotDeployed />}
    </div>
  );
}
