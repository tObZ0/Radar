import { Link } from "react-router-dom";
import { PageHead } from "../components/Visuals";

const questions: [string, string][] = [
  ["Does swapping through a knot cost more?", "No. The share comes out of the swap fee that the pool already charges. Pool A's liquidity providers receive the rest."],
  ["Can the creator take the crossed liquidity?", "No. The hook has no owner and no withdraw function, so nobody can remove it."],
  ["Can I remove liquidity that I added myself?", "Yes, at any time, together with the fees it earned. Use the knot's page or My liquidity."],
  ["Can the fee share be changed later?", "No. The tokens, the share and the fee are fixed when the knot is created."],
  ["Which tokens work?", "Standard ERC-20 tokens on the same chain. Tokens that charge a fee on transfer, or whose balances change on their own, are not supported."],
  ["Why does a new knot show no liquidity?", "Pool A opens empty. Someone, usually the creator, has to add the first liquidity before anyone can trade."],
  ["What happens to a fee that cannot cross?", "It is held by the knot and tried again on the next swap in pool A."],
];
const risks: [string, string][] = [
  ["The contracts have not been audited", "A bug could lead to a loss of funds. Do not put in more than you can afford to lose."],
  ["Crossings can be traded around", "Crossings have a price impact limit but no price oracle. Someone could trade just before and after one to capture part of it."],
  ["Opening prices are up to the creator", "If a pool opens at a price away from the market, traders will take the difference from whoever provides the liquidity."],
  ["Anyone can create a knot with any token", "A knot being listed here says nothing about the quality of its tokens. Check the token addresses yourself."],
];

const List = ({ items }: { items: [string, string][] }) => (
  <div className="faq">{items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
);

export function FaqPage() {
  return (
    <div className="wrap page prose">
      <PageHead title="Questions and risks">Short answers, and what to know before you use real money.</PageHead>
      <h2>Questions</h2>
      <List items={questions} />
      <h2>Risks</h2>
      <List items={risks} />
      <p><Link to="/contracts">See the contract addresses</Link></p>
    </div>
  );
}
