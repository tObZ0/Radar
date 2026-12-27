"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { erc20Abi, maxUint256, type Abi, type Address, type Hex } from "viem";
import { useConfig as useWagmiConfig } from "wagmi";
import { getPublicClient, getWalletClient, switchChain } from "wagmi/actions";
import { curveAbi, distributorAbi, factoryAbi, fairAbi, gateAbi, mockStockAbi, routerAbi } from "@/lib/abi";
import { hashTerms } from "@/lib/permit";
import type { PermitResponse, TokenDetail } from "@/lib/types";
import { api, useAccountCtx, useConfig } from "./providers";

const REFRESH = ["tokens", "token", "portfolio", "rewards", "creator", "leaderboards", "balance", "notifications", "alerts", "watchlist"];
const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 600);
export interface TradeArgs { token: TokenDetail; side: "buy" | "sell"; /** Quote for buys, tokens for sells, shares for Fair Launch sales. */ amount: bigint; /** Quote needed for a Fair Launch purchase. */ maxQuote: bigint; minOut: bigint }

/** Every state change the UI can make. In demo mode these call the simulated ledger; otherwise they send wallet transactions. */
export function useActions() {
  const cfg = useConfig();
  const wagmi = useWagmiConfig();
  const qc = useQueryClient();
  const { ensureSession, address, setConnectOpen } = useAccountCtx();
  const demo = cfg.mode === "demo";
  const refresh = useCallback(() => Promise.all(REFRESH.map((k) => qc.invalidateQueries({ queryKey: [k] }))), [qc]);

  const send = useCallback(async (to: Address, abi: unknown, functionName: string, args: unknown[], value?: bigint): Promise<Hex> => {
    if (!address) { setConnectOpen(true); throw new Error("Connect a wallet first."); }
    await switchChain(wagmi, { chainId: cfg.chainId });
    const wallet = await getWalletClient(wagmi, { chainId: cfg.chainId });
    const pub = getPublicClient(wagmi, { chainId: cfg.chainId })!;
    const call = { address: to, abi: abi as Abi, functionName, args, value, account: wallet.account };
    // Simulating first turns a doomed transaction into a readable message before any fee is spent.
    const { request } = await pub.simulateContract(call);
    // Headroom over the estimate: a pool's first trade in a new block writes extra price-history
    // slots that an estimate made against the current block does not see.
    const gas = await pub.estimateContractGas(call);
    const spare = gas * 3n / 10n;
    const hash = await wallet.writeContract({ ...request, gas: gas + 60_000n + (spare < 500_000n ? spare : 500_000n) } as never);
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("The transaction was reverted on-chain.");
    for (let i = 0; i < 20; i++) {
      const s = await api<{ cursor: number; error: string | null }>("/api/sync", { method: "POST" });
      if (s.cursor >= Number(receipt.blockNumber) || s.error) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    return hash;
  }, [address, setConnectOpen, wagmi, cfg.chainId]);

  const approve = useCallback(async (token: Address, spender: Address, need: bigint, exact = true) => {
    const pub = getPublicClient(wagmi, { chainId: cfg.chainId })!;
    const have = await pub.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [address!, spender] });
    if (have < need) await send(token, erc20Abi, "approve", [spender, exact ? need : maxUint256]);
  }, [wagmi, cfg.chainId, address, send]);

  const trade = useCallback(async ({ token: t, side, amount, maxQuote, minOut }: TradeArgs): Promise<string> => {
    let hash: string;
    if (demo) {
      await ensureSession();
      hash = (await api<{ txHash: string }>("/api/trades", { json: { token: t.address, side, amount: amount.toString(), minOut: minOut.toString() } })).txHash;
    } else {
      const quote = cfg.quotes.find((q) => q.symbol === t.quote);
      if (!quote) throw new Error("This launch uses a pricing token the app no longer lists.");
      const native = quote.native, buy = side === "buy";
      if (!address) { setConnectOpen(true); throw new Error("Connect a wallet first."); }
      const m = t.state.market;
      if (t.graduated) {
        if (buy) {
          if (!native) await approve(quote.address, cfg.router, amount);
          const path = [quote.address, t.address];
          hash = native ? await send(cfg.router, routerAbi, "swapExactETHForTokensSupportingFeeOnTransferTokens", [minOut, path, address, deadline()], amount)
            : await send(cfg.router, routerAbi, "swapExactTokensForTokensSupportingFeeOnTransferTokens", [amount, minOut, path, address, deadline()]);
        } else {
          await approve(t.address, cfg.router, amount);
          hash = await send(cfg.router, routerAbi, native ? "swapExactTokensForETHSupportingFeeOnTransferTokens" : "swapExactTokensForTokensSupportingFeeOnTransferTokens", [amount, minOut, [t.address, quote.address], address, deadline()]);
        }
      } else if (t.kind === "fair") {
        if (buy && !native) await approve(quote.address, m, maxQuote);
        hash = buy ? await send(m, fairAbi, "buyShares", [amount, maxQuote, deadline()], native ? maxQuote : undefined) : await send(m, fairAbi, "sellShares", [amount, minOut, deadline()]);
      } else {
        if (buy && !native) await approve(quote.address, m, amount);
        hash = buy ? await send(m, curveAbi, "buy", [amount, minOut, deadline()], native ? amount : undefined) : await send(m, curveAbi, "sell", [amount, minOut, deadline()]);
      }
    }
    await refresh();
    return hash;
  }, [demo, ensureSession, cfg, address, setConnectOpen, approve, send, refresh]);

  /** Asks the permit contract itself whether this permit is valid, before the wallet is involved. */
  const checkPermit = useCallback(async (p: PermitResponse): Promise<boolean> => {
    const pub = getPublicClient(wagmi, { chainId: cfg.chainId })!;
    return pub.readContract({ address: cfg.gate, abi: gateAbi, functionName: "check", args: [hashTerms({ ...p.terms, target: BigInt(p.terms.target) }), p.permitId, BigInt(p.expiresAt), p.signature] });
  }, [wagmi, cfg]);

  const launch = useCallback(async (p: PermitResponse): Promise<{ token: Address; txHash: string }> => {
    const out = demo ? await api<{ token: Address; txHash: string }>("/api/launches", { json: { terms: p.terms, permitId: p.permitId, signature: p.signature } })
      : { token: p.token, txHash: await send(cfg.factory, factoryAbi, "createLaunch", [{ ...p.terms, target: BigInt(p.terms.target) }, { permitId: p.permitId, expiresAt: BigInt(p.expiresAt), signature: p.signature }]) };
    await refresh();
    return out;
  }, [demo, send, cfg.factory, refresh]);

  const claimDividends = useCallback(async (token: Address, distributor: Address | null) => {
    if (demo) { await ensureSession(); await api("/api/claims", { json: { token, type: "dividends" } }); } else await send(distributor!, distributorAbi, "claim", []);
    await refresh();
  }, [demo, ensureSession, send, refresh]);
  const claimFees = useCallback(async (token: Address, market: Address) => {
    if (demo) { await ensureSession(); await api("/api/claims", { json: { token, type: "fees" } }); } else await send(market, curveAbi, "claimCreatorFees", []);
    await refresh();
  }, [demo, ensureSession, send, refresh]);
  const faucet = useCallback(async (stock: Address) => { await send(stock, mockStockAbi, "faucet", []); await refresh(); }, [send, refresh]);

  return { trade, launch, checkPermit, claimDividends, claimFees, faucet, refresh };
}
