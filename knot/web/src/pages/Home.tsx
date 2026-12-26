import { useState } from "react";
import { Link } from "react-router-dom";
import { ErrorNote } from "../components/common";
import { KnotCard } from "../components/KnotCard";
import { KnotScene } from "../components/KnotScene";
import { FeeBar } from "../components/Visuals";
import { chain, deployment } from "../config";
import { useDeployment, useKnots } from "../hooks/data";
import { formatAmount } from "../lib/math";

function LiveStatus() {
  const check = useDeployment();
  const live = check.data?.live;
  const knots = useKnots(live === true);
  if (deployment && check.isPending) return null;
  if (check.error) return <span className="pill">Cannot reach {chain.name} right now</span>;
  if (!live) return <span className="pill">Not live on {chain.name} yet</span>;
  const count = knots.data?.pages[0].count;
  return <Link to="/knots" className="pill pill-live">{count === undefined ? `Live on ${chain.name}` : `${count} ${count === 1n ? "knot" : "knots"} live on ${chain.name}`}</Link>;
}

function Calculator() {
  const [size, setSize] = useState(10);
  const [share, setShare] = useState(20);
  const fee = BigInt(size) * 3n * 10n ** 15n; // 0.30% of the swap
  const cross = (fee * BigInt(share)) / 100n;
  return (
    <section className="band" aria-labelledby="calc-title">
      <div className="calc">
        <div>
          <h2 id="calc-title">See where a fee goes</h2>
          <p>Move the sliders. This example uses a pool with a 0.30% swap fee, and the trader pays the same fee either way.</p>
          <div className="field">
            <label htmlFor="calc-size">Swap size <output>{size} ETH</output></label>
            <input id="calc-size" type="range" min="1" max="100" value={size} onChange={(e) => setSize(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="calc-share">Fee share <output>{share}%</output></label>
            <input id="calc-share" type="range" min="1" max="50" value={share} onChange={(e) => setShare(Number(e.target.value))} />
          </div>
        </div>
        <div className="card calc-out" aria-live="polite">
          <p className="calc-total"><small>Swap fee</small>{formatAmount(fee, 18)} ETH</p>
          <FeeBar share={share} />
          <div className="calc-split">
            <p className="text-a"><small>Stays with pool A</small>{formatAmount(fee - cross, 18)} ETH</p>
            <p className="text-b"><small>Crosses to pool B</small>{formatAmount(cross, 18)} ETH</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function LatestKnots() {
  const q = useKnots();
  const knots = q.data?.pages[0].knots.slice(0, 3) ?? [];
  if (q.error && !q.data) return <section className="wrap section"><ErrorNote error={q.error} retry={() => q.refetch()} /></section>;
  if (!knots.length) return null;
  return (
    <section className="wrap section">
      <div className="section-head"><h2>Latest knots</h2><Link to="/knots">See all</Link></div>
      <div className="cards">{knots.map((k) => <KnotCard key={k.knot} knot={k} />)}</div>
    </section>
  );
}

export function HomePage() {
  const live = useDeployment().data?.live === true;
  return (
    <>
      <section className="hero">
        <div className="wrap hero-text">
          <LiveStatus />
          <h1>Tie two pools together</h1>
          <p className="lead">Every swap in the first pool sends a share of its fee to the second, where it becomes liquidity for good.</p>
          <p className="row center">
            <Link className="button" to="/create">Create a knot</Link>
            <Link className="button button-quiet" to="/how-it-works">How it works</Link>
          </p>
        </div>
        <div className="hero-knot">
          <KnotScene />
          <span className="rope-label rope-label-a">Pool A</span>
          <span className="rope-label rope-label-b">Pool B</span>
        </div>
      </section>

      <section className="wrap section">
        <h2>One swap, two pools</h2>
        <ol className="steps">
          <li><h3>Someone swaps</h3><p>They trade ETH and token A in the first pool, and pay its normal swap fee.</p></li>
          <li><h3>A share crosses</h3><p>The knot takes the share its creator chose, from 1% to 50% of that fee, and buys token B.</p></li>
          <li><h3>The second pool grows</h3><p>All of the token B goes into the second pool as liquidity. Nobody can withdraw it.</p></li>
        </ol>
      </section>

      <Calculator />
      {live && <LatestKnots />}

      <section className="wrap section">
        <h2>What you can do with a knot</h2>
        <div className="uses">
          <div className="use use-a"><h3>Launch a token that supports another</h3><p>Pair your new token with one your community already holds. Trading yours deepens the market for theirs.</p><Link to="/create">Create a knot</Link></div>
          <div className="use use-b"><h3>Trade as usual</h3><p>The share comes out of the swap fee, so it costs you nothing extra. You see how much crossed after each swap.</p><Link to="/swap">Swap</Link></div>
          <div className="use"><h3>Provide liquidity</h3><p>Add to either pool and earn its swap fees. Your own liquidity stays yours to remove at any time.</p><Link to="/positions">My liquidity</Link></div>
        </div>
      </section>

      <section className="wrap closing">
        <h2>Pick two tokens. Tie the knot.</h2>
        <p>Choose the pair and the share, then deploy from your wallet.</p>
        <Link className="button" to="/create">Create a knot</Link>
      </section>
    </>
  );
}
