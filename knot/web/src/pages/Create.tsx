import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { parseEventLogs, type Address } from "viem";
import { useAccount, useWriteContract } from "wagmi";
import { knotFactoryAbi } from "../abi";
import { ErrorNote, Facts, Hex, Loading, NotDeployed, TxStatus, useIsLive } from "../components/common";
import { LocalTokenOptions, toAddress, TokenField } from "../components/TokenField";
import { FeeBar, PageHead, Tie } from "../components/Visuals";
import { RequireWallet } from "../components/Wallet";
import { chain, deployment } from "../config";
import { mineSalt, useClient, useStandardPools, useToken } from "../hooks/data";
import { useTx } from "../hooks/useTx";
import { formatAmount, formatPips, formatShare, priceToSqrtX96, tokensPerEth } from "../lib/math";

const MIN_SHARE = 1;
const MAX_SHARE = 50;

export function CreatePage() {
  const live = useIsLive();
  const client = useClient();
  const { address: account } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const tx = useTx();

  const [textA, setTextA] = useState("");
  const [textB, setTextB] = useState("");
  const [shareText, setShareText] = useState("20");
  const [swapFee, setSwapFee] = useState(3000);
  const [chosenPoolBFee, setPoolBFee] = useState<number>();
  const [priceA, setPriceA] = useState("");
  const [priceB, setPriceB] = useState("");
  const [created, setCreated] = useState<Address>();

  const addressA = toAddress(textA);
  const addressB = toAddress(textB);
  const a = useToken(addressA).data;
  const b = useToken(addressB).data;
  const pools = useStandardPools(live && b ? addressB : undefined);

  // Default to the deepest existing pool for token B.
  const deepest = useMemo(
    () => pools.data?.reduce<(typeof pools.data)[number] | undefined>((m, p) => (!m || p.liquidity > m.liquidity ? p : m), undefined),
    [pools.data],
  );
  const poolBFee = chosenPoolBFee ?? deepest?.key.fee ?? 3000;
  const existingB = pools.data?.find((p) => p.key.fee === poolBFee);

  const share = /^\d{1,3}$/.test(shareText.trim()) ? Number(shareText) : NaN;
  const shareOk = share >= MIN_SHARE && share <= MAX_SHARE;
  const same = !!addressA && addressA === addressB;
  const sqrtA = a && priceToSqrtX96(priceA, a.decimals);
  const sqrtB = existingB ? 0n : b && priceToSqrtX96(priceB, b.decimals);
  const ready = !!(live && a && b && !same && shareOk && sqrtA && sqrtB !== undefined && pools.data);

  async function deploy(event: FormEvent) {
    event.preventDefault();
    if (!ready || !account) return;
    setCreated(undefined);
    const receipt = await tx.run("Your knot is live.", async (steps) => {
      steps.say("Finding a valid address for the hook…");
      const salt = await mineSalt(client, account);
      const params = {
        tokenA: a.address, tokenB: b.address, feeShareBps: share * 100, swapFee, poolBFee,
        sqrtPriceAX96: sqrtA!, sqrtPriceBX96: sqrtB!,
      };
      const { request } = await client.simulateContract({
        address: deployment!.factory, abi: knotFactoryAbi, functionName: "createKnot", args: [params, salt], account,
      });
      steps.say("Confirm in your wallet…");
      const hash = await writeContractAsync({ ...request, chainId: chain.id });
      return { hash, receipt: await steps.confirm("Deploying the knot…", hash) };
    });
    const event0 = receipt && parseEventLogs({ abi: knotFactoryAbi, eventName: "KnotCreated", logs: receipt.logs })[0];
    if (event0) setCreated(event0.args.knot);
  }

  if (created) {
    return (
      <div className="wrap page prose">
        <PageHead title="Knot created">{a?.symbol} and {b?.symbol} are tied together.</PageHead>
        <TxStatus state={tx.state} />
        <div className="card"><Tie a={a?.symbol} b={b?.symbol} /><Facts rows={[
          ["Knot", `${a?.symbol} → ${b?.symbol}`],
          ["Fee share", formatShare(share * 100)],
          ["Hook address", <Hex kind="address" value={created} />],
        ]} /></div>
        <p>Pool A is empty until someone adds liquidity, so do that next.</p>
        <p className="row"><Link className="button" to={`/knots/${created}#liquidity`}>Open the knot and add liquidity</Link>
        <button type="button" onClick={() => { setCreated(undefined); setTextA(""); setTextB(""); setPriceA(""); setPriceB(""); tx.reset(); }}>Create another</button></p>
      </div>
    );
  }

  const crossPips = (swapFee * (shareOk ? share : 0)) / 100;

  return (
    <div className="wrap page">
      <PageHead title="Create a knot">Choose two tokens and how much of the fee should cross.</PageHead>
      {!live && <NotDeployed />}
      <LocalTokenOptions />
      <form onSubmit={deploy} className="split">
        <div className="card fields">
        <TokenField label="Token A" hint="Traded in the first pool, against ETH." value={textA} onChange={setTextA} />
        <TokenField label="Token B" hint="Receives liquidity in the second pool, against ETH." value={textB}
          onChange={(v) => { setTextB(v); setPoolBFee(undefined); }} />
        {same && <p role="alert">Token A and token B must be different.</p>}

        <div className="field">
          <label htmlFor="share">Fee share, %</label>
          <input type="range" min={MIN_SHARE} max={MAX_SHARE} value={shareOk ? share : MIN_SHARE} aria-label="Fee share slider" onChange={(e) => setShareText(e.target.value)} />
          <input id="share" inputMode="numeric" value={shareText} onChange={(e) => setShareText(e.target.value)} aria-describedby="share-info" />
          <small id="share-info" role={shareOk ? undefined : "alert"}>
            {shareOk ? "The part of each swap fee that crosses to the second pool." : `Enter a whole number from ${MIN_SHARE} to ${MAX_SHARE}.`}
          </small>
        </div>

        <div className="field">
          <label htmlFor="swap-fee">Total swap fee in pool A</label>
          <select id="swap-fee" value={swapFee} onChange={(e) => setSwapFee(Number(e.target.value))}>
            {[500, 3000, 10_000].map((f) => <option key={f} value={f}>{formatPips(f)}</option>)}
          </select>
          <small>What a trader pays. The fee share is taken out of this, not added on top.</small>
        </div>

        <div className="field">
          <label htmlFor="price-a">Opening price of pool A: 1 ETH = how many {a?.symbol ?? "token A"}?</label>
          <input id="price-a" inputMode="decimal" value={priceA} onChange={(e) => setPriceA(e.target.value)} />
          <small>Use the current market price. A wrong price will be traded against you.</small>
        </div>

        {b && live && !same && (pools.isPending ? <Loading what="existing pools for token B" />
          : pools.error ? <ErrorNote error={pools.error} retry={() => pools.refetch()} />
          : (
            <>
              <div className="field">
                <label htmlFor="pool-b">Pool B (ETH / {b.symbol})</label>
                <select id="pool-b" value={poolBFee} onChange={(e) => setPoolBFee(Number(e.target.value))}>
                  {[100, 500, 3000, 10_000].map((f) => {
                    const p = pools.data.find((x) => x.key.fee === f);
                    return <option key={f} value={f}>{formatPips(f)} fee, {p ? (p.liquidity > 0n ? "existing pool" : "existing, no liquidity") : "will be opened"}</option>;
                  })}
                </select>
              </div>
              {existingB ? (
                <p>This pool already exists at 1 ETH = {formatAmount(tokensPerEth(existingB.sqrtPriceX96), b.decimals)} {b.symbol}. Check that this matches the market.</p>
              ) : (
                <div className="field">
                  <label htmlFor="price-b">Opening price of pool B: 1 ETH = how many {b.symbol}?</label>
                  <input id="price-b" inputMode="decimal" value={priceB} onChange={(e) => setPriceB(e.target.value)} />
                </div>
              )}
            </>
          ))}

        </div>

        <section className="card preview" aria-label="Preview">
          <h2>Preview</h2>
          <Tie a={a?.symbol ?? "A"} b={b?.symbol ?? "B"} />
          <FeeBar share={shareOk ? share : 0} />
          <Facts rows={[
            ["Pool A", `ETH / ${a?.symbol ?? "token A"}`],
            ["Pool B", `ETH / ${b?.symbol ?? "token B"}`],
            ["Fee share", shareOk ? formatShare(share * 100) : "Not valid"],
            ["Trader pays in pool A", formatPips(swapFee)],
            ["Kept by pool A's liquidity providers", formatPips(swapFee - crossPips)],
            ["Crosses to pool B", formatPips(crossPips)],
            ["On a 1 ETH swap", `${formatAmount(BigInt(crossPips) * 10n ** 12n, 18)} ETH buys ${b?.symbol ?? "token B"} for pool B`],
          ]} />
          <p><small>These settings cannot be changed after deployment. Liquidity that crosses into pool B is permanent: nobody can withdraw it.</small></p>
          <RequireWallet>
            <button type="submit" className="button" disabled={!ready || tx.busy}>Deploy knot</button>
          </RequireWallet>
          <TxStatus state={tx.state} />
        </section>
      </form>
    </div>
  );
}
