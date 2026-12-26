import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAccount, useWriteContract } from "wagmi";
import { knotRouterAbi } from "../abi";
import { Empty, ErrorNote, Facts, Loading, NotDeployed, TxStatus, useIsLive } from "../components/common";
import { toAddress } from "../components/TokenField";
import { FeeBar, PageHead } from "../components/Visuals";
import { RequireWallet } from "../components/Wallet";
import { chain, deployment } from "../config";
import { readCrossings, useBalances, useClient, useDebounced, useKnot, useKnots, useQuote, useToken, type Crossing, type KnotView } from "../hooks/data";
import { deadline, useApproval } from "../hooks/useApproval";
import { useTx } from "../hooks/useTx";
import { crossingFee, formatAmount, formatPips, formatShare, lessBps, parseAmount, shortHex } from "../lib/math";

function KnotOption({ knot }: { knot: KnotView }) {
  const a = useToken(knot.tokenA).data?.symbol ?? shortHex(knot.tokenA);
  const b = useToken(knot.tokenB).data?.symbol ?? shortHex(knot.tokenB);
  return <option value={knot.knot}>{`${a} → ${b}, ${formatShare(knot.feeShareBps)} (${shortHex(knot.knot)})`}</option>;
}

function SwapForm({ knot }: { knot: KnotView }) {
  const client = useClient();
  const { address: account } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const approve = useApproval();
  const tx = useTx();
  const qa = useToken(knot.tokenA);
  const qb = useToken(knot.tokenB);
  const [buy, setBuy] = useState(true);
  const [text, setText] = useState("");
  const [slippage, setSlippage] = useState("0.5");
  const [result, setResult] = useState<Crossing>();

  const a = qa.data;
  const b = qb.data;
  const inDecimals = buy ? 18 : (a?.decimals ?? 18);
  const amount = parseAmount(text, inDecimals);
  const quotedAmount = useDebounced(amount);
  const quote = useQuote(knot.poolA.key, buy, quotedAmount);
  const balances = useBalances(account, knot.tokenA).data;
  const slippageBps = parseAmount(slippage, 2);
  const slippageOk = !!slippageBps && slippageBps <= 5000n;

  const failed = qa.error ? qa : qb.error ? qb : undefined;
  if (failed) return <ErrorNote error={failed.error} retry={() => failed.refetch()} />;
  if (!a || !b) return <Loading what="tokens" />;

  const [inSymbol, outSymbol, outDecimals] = buy ? ["ETH", a.symbol, a.decimals] : [a.symbol, "ETH", 18];
  const balance = balances && (buy ? balances.eth : balances.token);
  const poor = !!amount && balance !== undefined && balance < amount;
  const fresh = amount !== undefined && amount === quotedAmount;
  const out = fresh ? quote.data : undefined;
  const minOut = out !== undefined && slippageOk ? lessBps(out, slippageBps) : undefined;
  const fee = out !== undefined ? crossingFee(buy, amount!, out, knot.crossFee) : undefined;

  async function swap(event: FormEvent) {
    event.preventDefault();
    if (!amount || minOut === undefined || poor || !account) return;
    setResult(undefined);
    const receipt = await tx.run("Swap complete.", async (steps) => {
      if (!buy) await approve(steps, account, a!.address, a!.symbol, amount);
      const { request } = await client.simulateContract({
        address: deployment!.router, abi: knotRouterAbi, functionName: "swapExactIn", account,
        args: [knot.poolA.key, buy, amount, minOut, deadline()], value: buy ? amount : 0n,
      });
      steps.say("Confirm in your wallet…");
      const hash = await writeContractAsync({ ...request, chainId: chain.id });
      return { hash, receipt: await steps.confirm("Swapping…", hash) };
    });
    if (receipt) {
      setText("");
      setResult(readCrossings(receipt.logs.filter((l) => l.address.toLowerCase() === knot.knot.toLowerCase()))[0]);
    }
  }

  return (
    <>
      {knot.poolA.liquidity === 0n && (
        <Empty><p>Pool A has no liquidity at this price, so it cannot be traded yet.</p><p><Link to={`/knots/${knot.knot}`}>Add liquidity</Link></p></Empty>
      )}
      <form onSubmit={swap} className="card fields">
        <div className="row between" role="group" aria-label="Direction">
          <strong className="direction">{inSymbol} → {outSymbol}</strong>
          <button type="button" disabled={tx.busy} onClick={() => { setBuy(!buy); setText(""); setResult(undefined); tx.reset(); }}>Reverse</button>
        </div>
        <div className="field">
          <label htmlFor="amount">You pay, {inSymbol}</label>
          <input id="amount" className="big" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-describedby="amount-info" />
          <small id="amount-info">
            {balance !== undefined && `Balance: ${formatAmount(balance, inDecimals)} ${inSymbol}`}
          </small>
          {text.trim() && !amount && <small role="alert">Enter a positive number with at most {inDecimals} decimals.</small>}
          {poor && <small role="alert">Not enough {inSymbol}.</small>}
        </div>
        <div className="field">
          <label htmlFor="slippage">Slippage limit, %</label>
          <input id="slippage" inputMode="decimal" value={slippage} onChange={(e) => setSlippage(e.target.value)} />
          {!slippageOk && <small role="alert">Enter 0.01 to 50.</small>}
        </div>

        {amount && (quote.error && fresh ? <ErrorNote error={quote.error} retry={() => quote.refetch()} />
          : out === undefined ? <Loading what="quote" />
          : (
            <section className="quote" aria-label="Quote">
              <p className="receive"><small>You receive</small>{formatAmount(out, outDecimals)} {outSymbol}</p>
              <FeeBar share={knot.feeShareBps / 100} />
              <Facts rows={[
                ["At least", minOut !== undefined ? `${formatAmount(minOut, outDecimals)} ${outSymbol}` : "Set a valid slippage limit"],
                ["Total swap fee", formatPips(knot.swapFee)],
                [`Share that feeds the ETH / ${b.symbol} pool`, `${formatShare(knot.feeShareBps)} of the fee = ${formatAmount(fee!, 18)} ETH`],
              ]} />
              <p><small>The fee share is already included in the amount you receive. It buys {b.symbol} and is added to pool B in the same transaction.</small></p>
            </section>
          ))}

        <RequireWallet>
          <button type="submit" className="button" disabled={minOut === undefined || poor || balance === undefined || tx.busy}>Swap</button>
        </RequireWallet>
      </form>
      <TxStatus state={tx.state} />
      {result && (
        <div className="notice crossed" data-testid="crossing">
          {result.kind === "crossed" ? (
            <p>{formatAmount(result.feeTaken, 18)} ETH of your swap fee crossed. The knot spent {formatAmount(result.ethSpent, 18)} ETH on {formatAmount(result.amountBought, b.decimals)} {b.symbol} and added it to the ETH / {b.symbol} pool.</p>
          ) : (
            <p>{formatAmount(result.feeTaken, 18)} ETH of your swap fee was taken, but pool B could not absorb it. It is held for the next crossing.</p>
          )}
          <p><Link to={`/knots/${knot.knot}`}>See the knot</Link></p>
        </div>
      )}
    </>
  );
}

function SwapPicker() {
  const [params, setParams] = useSearchParams();
  const list = useKnots();
  const asked = toAddress(params.get("knot") ?? "");
  const knots = list.data?.pages.flatMap((p) => p.knots) ?? [];
  const selected = asked ?? knots[0]?.knot;
  const one = useKnot(selected);

  if (list.isPending) return <Loading what="knots" />;
  if (list.error && !list.data) return <ErrorNote error={list.error} retry={() => list.refetch()} />;
  if (!knots.length) return <Empty><p>There are no knots to trade through yet.</p><p><Link to="/create">Create the first one</Link></p></Empty>;
  const current = one.data;
  return (
    <>
      <div className="field">
        <label htmlFor="knot">Knot</label>
        <select id="knot" value={selected} onChange={(e) => setParams({ knot: e.target.value })}>
          {current && !knots.some((k) => k.knot === current.knot) && <KnotOption knot={current} />}
          {knots.map((k) => <KnotOption key={k.knot} knot={k} />)}
        </select>
        {list.hasNextPage && <button type="button" onClick={() => list.fetchNextPage()}>Load more knots</button>}
      </div>
      {current ? <SwapForm key={current.knot} knot={current} />
        : one.error ? <ErrorNote error={one.error} retry={() => one.refetch()} />
        : <Loading what="knot" />}
    </>
  );
}

export function SwapPage() {
  const live = useIsLive();
  return (
    <div className="wrap page swap">
      <PageHead title="Swap">Trade through the first pool of a knot. A share of the fee you pay feeds the second pool.</PageHead>
      {live ? <SwapPicker /> : <NotDeployed />}
    </div>
  );
}
