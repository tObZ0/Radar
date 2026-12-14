"use client";
/**
 * Talking to the sender's or recipient's own Ethereum wallet in the browser
 * (MetaMask, Coinbase Wallet, Rabby, Phantom…), found via EIP-6963 announcements or
 * the classic window.ethereum. Keys never leave the wallet.
 */
import type { Address, Hex } from "viem";

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
export type InjectedWallet = { name: string; icon?: string; rdns?: string; provider: Eip1193 };

export function discoverWallets(onChange: (w: InjectedWallet[]) => void): () => void {
  const found = new Map<string, InjectedWallet>();
  const emit = () => onChange([...found.values()]);
  const onAnnounce = (e: Event) => {
    const d = (e as CustomEvent).detail as { info: { name: string; icon: string; rdns: string; uuid: string }; provider: Eip1193 };
    found.set(d.info.rdns || d.info.uuid, { name: d.info.name, icon: d.info.icon, rdns: d.info.rdns, provider: d.provider });
    emit();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const legacy = (window as unknown as { ethereum?: Eip1193 }).ethereum;
  const t = setTimeout(() => { if (!found.size && legacy) { found.set("injected", { name: "Browser wallet", provider: legacy }); emit(); } }, 300);
  return () => { window.removeEventListener("eip6963:announceProvider", onAnnounce); clearTimeout(t); };
}

export async function connect(w: InjectedWallet): Promise<Address> {
  const accts = (await w.provider.request({ method: "eth_requestAccounts" })) as Address[];
  if (!accts?.[0]) throw new Error("The wallet didn't share an address.");
  return accts[0];
}

/** Makes sure the wallet is on `chainId`, adding Base if it doesn't know it yet. */
export async function ensureChain(w: InjectedWallet, chainId: number, rpc: string) {
  const hex = `0x${chainId.toString(16)}`;
  const current = (await w.provider.request({ method: "eth_chainId" })) as string;
  if (current?.toLowerCase() === hex) return;
  try {
    await w.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (e) {
    if ((e as { code?: number })?.code !== 4902) throw e;
    await w.provider.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hex, chainName: chainId === 8453 ? "Base" : `Chain ${chainId}`, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: [rpc], blockExplorerUrls: chainId === 8453 ? ["https://basescan.org"] : [] }],
    });
  }
}

export async function sendTx(w: InjectedWallet, from: Address, tx: { to: Address; value: bigint; data?: Hex }): Promise<Hex> {
  return (await w.provider.request({
    method: "eth_sendTransaction",
    params: [{ from, to: tx.to, value: `0x${tx.value.toString(16)}`, ...(tx.data ? { data: tx.data } : {}) }],
  })) as Hex;
}

export function friendlyEvmError(e: unknown): string {
  const m = String((e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? e);
  if ((e as { code?: number })?.code === 4001 || /user rejected|denied|cancel/i.test(m)) return "You cancelled in your wallet. Nothing was sent.";
  if (/insufficient funds|exceeds balance|transfer amount exceeds/i.test(m)) return "There isn't enough in this wallet (you also need a little ETH on Base for gas).";
  if (/already been opened/i.test(m)) return "This envelope has already been opened.";
  if (/fetch|network|timeout/i.test(m)) return "Couldn't reach Base. Check your connection and try again.";
  return m.length > 160 ? m.slice(0, 160) + "…" : m;
}
