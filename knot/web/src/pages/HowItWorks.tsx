import { Link } from "react-router-dom";
import { FeeBar, PageHead } from "../components/Visuals";

export function HowItWorksPage() {
  return (
    <div className="wrap page prose">
      <PageHead title="How it works">A knot is a small contract attached to one Uniswap v4 pool. It feeds a second pool each time someone swaps.</PageHead>

      <h2>The two pools</h2>
      <div className="columns">
        <div className="card side-a"><h3>Pool A: ETH / token A</h3><p>A new pool that opens with the knot. Its hook runs on every swap.</p></div>
        <div className="card side-b"><h3>Pool B: ETH / token B</h3><p>A standard pool with no hook. If one already exists, the knot can use it, so real markets get deeper.</p></div>
      </div>

      <h2>The fee share</h2>
      <p>Say pool A charges 0.30% and the knot has a 20% share. On a 1 ETH swap the trader pays 0.003 ETH in fees:</p>
      <FeeBar share={20} />
      <div className="calc-split"><p className="text-a"><small>Pool A's liquidity providers</small>0.0024 ETH</p><p className="text-b"><small>Crosses to pool B</small>0.0006 ETH</p></div>
      <p>The share is taken out of the fee, not added on top. It is set when the knot is created and can never be changed.</p>

      <h2>What happens in a crossing</h2>
      <ol className="steps">
        <li><h3>Take</h3><p>The hook takes its share of the fee in ETH.</p></li>
        <li><h3>Buy</h3><p>It spends that ETH on token B in pool B.</p></li>
        <li><h3>Add</h3><p>It adds all of the token B to pool B, in the same transaction as the swap.</p></li>
      </ol>

      <h2>Where the liquidity sits</h2>
      <p>The crossing adds only token B, so it is placed just below pool B's current price. It becomes active as people buy token B and the price moves through it.</p>
      <p>The hook has no owner and no withdraw function. What crosses stays in pool B permanently, and the trading fees it earns feed later crossings.</p>

      <h2>When pool B is not ready</h2>
      <p>If pool B is empty, or a crossing would move its price by more than about 2%, the remaining ETH waits inside the knot and is tried again on the next swap. Trading in pool A never stops because of pool B.</p>

      <p className="row"><Link className="button" to="/create">Create a knot</Link><Link className="button button-quiet" to="/faq">Questions and risks</Link></p>
    </div>
  );
}
