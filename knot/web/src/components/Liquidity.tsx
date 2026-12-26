import { useState, type FormEvent } from "react";
import { useAccount, useWriteContract } from "wagmi";
import { knotRouterAbi } from "../abi";
import { chain, deployment } from "../config";
import { useBalances, useClient, useMyLiquidity, type PoolView, type Token } from "../hooks/data";
import { deadline, useApproval } from "../hooks/useApproval";
import { useTx } from "../hooks/useTx";
import { depth, formatAmount, lessBps, parseAmount, tokenForEth } from "../lib/math";
import { TxStatus } from "./common";
import { RequireWallet } from "./Wallet";

const SLIPPAGE = 100n; // 1%

export function LiquidityPanel({ name, pool, token }: { name: string; pool: PoolView; token: Token }) {
  const client = useClient();
  const { address: account } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const approve = useApproval();
  const tx = useTx();
  const [text, setText] = useState("");
  const balances = useBalances(account, token.address).data;
  const mine = useMyLiquidity(pool.key, account).data ?? 0n;

  const eth = parseAmount(text, 18);
  const needed = eth && tokenForEth(eth, pool.sqrtPriceX96);
  // Offer slightly more token than needed so that ETH stays the limiting side if the price drifts.
  const tokenMax = needed ? (needed * 1005n) / 1000n + 1n : undefined;
  const problem = !eth || !tokenMax ? undefined
    : !balances ? undefined
    : balances.eth < eth ? "Not enough ETH."
    : balances.token < tokenMax ? `Not enough ${token.symbol}: you have ${formatAmount(balances.token, token.decimals)}.`
    : undefined;
  const inPool = depth(mine, pool.sqrtPriceX96);
  const id = `liquidity-${name.replace(/\s/g, "-")}`;

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!eth || !needed || !tokenMax || problem || !account) return;
    const receipt = await tx.run(`Liquidity added to ${name}.`, async (steps) => {
      await approve(steps, account, token.address, token.symbol, tokenMax);
      const { request } = await client.simulateContract({
        address: deployment!.router, abi: knotRouterAbi, functionName: "addLiquidity", account, value: eth,
        args: [pool.key, tokenMax, lessBps(eth, SLIPPAGE), lessBps(needed, SLIPPAGE), deadline()],
      });
      steps.say("Confirm in your wallet…");
      const hash = await writeContractAsync({ ...request, chainId: chain.id });
      return { hash, receipt: await steps.confirm("Adding liquidity…", hash) };
    });
    if (receipt) setText("");
  }

  async function remove() {
    if (!account) return;
    await tx.run(`Your liquidity was removed from ${name}.`, async (steps) => {
      const { request } = await client.simulateContract({
        address: deployment!.router, abi: knotRouterAbi, functionName: "removeLiquidity", account,
        args: [pool.key, mine, lessBps(inPool.eth, SLIPPAGE), lessBps(inPool.token, SLIPPAGE), deadline()],
      });
      steps.say("Confirm in your wallet…");
      const hash = await writeContractAsync({ ...request, chainId: chain.id });
      return { hash, receipt: await steps.confirm("Removing liquidity…", hash) };
    });
  }

  return (
    <section className={`card side-${name === "pool A" ? "a" : "b"}`} aria-label={`Liquidity for ${name}`}>
      <h3>Add liquidity to {name}</h3>
      <form onSubmit={add}>
        <div className="field">
          <label htmlFor={id}>ETH amount</label>
          <input id={id} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
          <small>{needed ? `Plus about ${formatAmount(needed, token.decimals)} ${token.symbol}. Full price range.` : "Added over the full price range, with a matching amount of token."}</small>
          {problem && <small role="alert">{problem}</small>}
        </div>
        <RequireWallet>
          <span className="row">
            <button type="submit" className="button" disabled={!tokenMax || !!problem || !balances || tx.busy}>Add liquidity</button>
            {mine > 0n && <button type="button" disabled={tx.busy} onClick={remove}>Remove all of mine</button>}
          </span>
        </RequireWallet>
        {mine > 0n && <small>Your share: {formatAmount(inPool.eth, 18)} ETH + {formatAmount(inPool.token, token.decimals)} {token.symbol}, before fees earned.</small>}
      </form>
      <TxStatus state={tx.state} />
    </section>
  );
}
