"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createWalletClient, custom, numberToHex, type Address, type EIP1193Provider, type WalletClient } from "viem";
import { chain, config } from "./config";
import { createVault, emptyVault, openVault, sealVault, vaultExists, type VaultData, type VaultKey } from "./vault";

// ---------------------------------------------------------------- wallet (EIP-6963 discovery)

interface WalletInfo {
  uuid: string;
  name: string;
  icon: string;
  provider: EIP1193Provider;
}

interface WalletState {
  wallets: WalletInfo[];
  account: Address | null;
  chainId: number | null;
  walletName: string | null;
  connect: (w?: WalletInfo) => Promise<void>;
  disconnect: () => void;
  ensureChain: () => Promise<void>;
  walletClient: WalletClient | null;
}

const WalletCtx = createContext<WalletState | null>(null);

export function useWallet() {
  const v = useContext(WalletCtx);
  if (!v) throw new Error("WalletProvider missing");
  return v;
}

function WalletProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [active, setActive] = useState<WalletInfo | null>(null);
  const [account, setAccount] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);

  useEffect(() => {
    const found = new Map<string, WalletInfo>();
    const onAnnounce = (e: Event) => {
      const d = (e as CustomEvent).detail as { info: { uuid: string; name: string; icon: string }; provider: EIP1193Provider };
      found.set(d.info.uuid, { ...d.info, provider: d.provider });
      setWallets([...found.values()]);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const t = setTimeout(() => {
      const eth = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
      if (found.size === 0 && eth) setWallets([{ uuid: "injected", name: "Browser wallet", icon: "", provider: eth }]);
    }, 400);
    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const p = active.provider;
    const onAccounts = (a: unknown) => setAccount(((a as string[])[0] as Address) ?? null);
    const onChain = (c: unknown) => setChainId(Number(c as string));
    p.on("accountsChanged", onAccounts as never);
    p.on("chainChanged", onChain as never);
    return () => {
      p.removeListener("accountsChanged", onAccounts as never);
      p.removeListener("chainChanged", onChain as never);
    };
  }, [active]);

  // Silent reconnect to the wallet used last time (eth_accounts never prompts).
  useEffect(() => {
    if (active) return;
    let last: string | null = null;
    try {
      last = localStorage.getItem("nocturne.wallet");
    } catch {
      /* storage unavailable */
    }
    const w = wallets.find((x) => x.uuid === last);
    if (!w) return;
    (async () => {
      const accts = (await w.provider.request({ method: "eth_accounts" })) as Address[];
      if (!accts[0]) return;
      const cid = (await w.provider.request({ method: "eth_chainId" })) as string;
      setActive(w);
      setAccount(accts[0]);
      setChainId(Number(cid));
    })().catch(() => undefined);
  }, [wallets, active]);

  const connect = useCallback(
    async (w?: WalletInfo) => {
      const target = w ?? wallets[0];
      if (!target) throw new Error("No EVM wallet detected in this browser");
      const accts = (await target.provider.request({ method: "eth_requestAccounts" })) as Address[];
      const cid = (await target.provider.request({ method: "eth_chainId" })) as string;
      setActive(target);
      setAccount(accts[0] ?? null);
      setChainId(Number(cid));
      try {
        localStorage.setItem("nocturne.wallet", target.uuid);
      } catch {
        /* storage unavailable */
      }
    },
    [wallets],
  );

  const ensureChain = useCallback(async () => {
    if (!active) throw new Error("Connect a wallet first");
    const hex = numberToHex(config.chainId);
    try {
      await active.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      if ((e as { code?: number }).code !== 4902) throw e;
      await active.provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: hex,
            chainName: "Elysium",
            nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
            rpcUrls: [config.rpcUrl],
            blockExplorerUrls: config.explorerUrl ? [config.explorerUrl] : undefined,
          },
        ],
      });
    }
    setChainId(config.chainId);
  }, [active]);

  const walletClient = useMemo(
    () => (active && account ? createWalletClient({ account, chain, transport: custom(active.provider) }) : null),
    [active, account],
  );

  const value: WalletState = {
    wallets,
    account,
    chainId,
    walletName: active?.name ?? null,
    connect,
    disconnect: () => {
      try {
        localStorage.removeItem("nocturne.wallet");
      } catch {
        /* storage unavailable */
      }
      setActive(null);
      setAccount(null);
    },
    ensureChain,
    walletClient,
  };
  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>;
}

// ---------------------------------------------------------------- vault

type VaultStatus = "loading" | "none" | "locked" | "unlocked";
interface VaultState {
  status: VaultStatus;
  data: VaultData | null;
  create: (pass: string) => Promise<void>;
  unlock: (pass: string) => Promise<void>;
  lock: () => void;
  update: (fn: (d: VaultData) => VaultData) => Promise<VaultData>;
  refresh: () => void;
}
const VaultCtx = createContext<VaultState | null>(null);
export function useVault() {
  const v = useContext(VaultCtx);
  if (!v) throw new Error("VaultProvider missing");
  return v;
}

function VaultProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [data, setData] = useState<VaultData | null>(null);
  const vk = useRef<VaultKey | null>(null);
  const dataRef = useRef<VaultData | null>(null);

  const refresh = useCallback(() => setStatus(vaultExists() ? (vk.current ? "unlocked" : "locked") : "none"), []);
  useEffect(refresh, [refresh]);

  // Auto-lock after 20 minutes without activity.
  useEffect(() => {
    if (status !== "unlocked") return;
    let t = setTimeout(lockNow, 20 * 60_000);
    const bump = () => {
      clearTimeout(t);
      t = setTimeout(lockNow, 20 * 60_000);
    };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  function lockNow() {
    vk.current = null;
    dataRef.current = null;
    setData(null);
    setStatus(vaultExists() ? "locked" : "none");
  }

  const value: VaultState = {
    status,
    data,
    refresh,
    create: async (pass) => {
      if (pass.length < 10) throw new Error("Use at least 10 characters");
      const d = emptyVault();
      vk.current = await createVault(d, pass);
      dataRef.current = d;
      setData(d);
      setStatus("unlocked");
    },
    unlock: async (pass) => {
      const r = await openVault(pass);
      vk.current = r.vk;
      dataRef.current = r.data;
      setData(r.data);
      setStatus("unlocked");
    },
    lock: lockNow,
    update: async (fn) => {
      if (!vk.current || !dataRef.current) throw new Error("Vault is locked");
      const next = fn(structuredClone(dataRef.current));
      await sealVault(next, vk.current);
      dataRef.current = next;
      setData(next);
      return next;
    },
  };
  return <VaultCtx.Provider value={value}>{children}</VaultCtx.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={qc}>
      <WalletProvider>
        <VaultProvider>{children}</VaultProvider>
      </WalletProvider>
    </QueryClientProvider>
  );
}
