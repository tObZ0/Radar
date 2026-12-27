"use client";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { defineChain, type Address } from "viem";
import { createConfig, http, injected, useConnection, useDisconnect, useSignMessage, WagmiProvider } from "wagmi";
import { walletConnect } from "wagmi/connectors";
import { APP_NAME } from "@/lib/brand";
import type { PublicConfig } from "@/lib/types";

// ---- API client -----------------------------------------------------------------------------
export async function api<T>(path: string, init?: { method?: string; json?: unknown; body?: BodyInit; type?: string }): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { method: init?.method ?? (init?.json || init?.body ? "POST" : "GET"), headers: init?.json ? { "content-type": "application/json" } : init?.type ? { "content-type": init.type } : undefined, body: init?.json ? JSON.stringify(init.json) : init?.body });
  } catch { throw new Error("Could not reach the server. Check your connection and try again."); }
  const data = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok || !data) throw new Error(data?.error ?? "Something went wrong. Try again.");
  return data;
}

// ---- contexts ---------------------------------------------------------------------------------
interface Session { address: Address; type: "wallet" | "demo" }
interface Account {
  address: Address | null; kind: "wallet" | "demo" | null; signedIn: boolean; wrongNetwork: boolean;
  ensureSession: () => Promise<Address>; startDemo: () => Promise<void>; signOut: () => Promise<void>; connectOpen: boolean; setConnectOpen: (v: boolean) => void;
}
interface Toast { id: number; text: string; tone: "info" | "good" | "bad" }
const ConfigCtx = createContext<PublicConfig & { walletConnect: boolean }>(null as never);
const AccountCtx = createContext<Account>(null as never);
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useConfig = () => useContext(ConfigCtx);
export const useAccountCtx = () => useContext(AccountCtx);
export const useToast = () => useContext(ToastCtx);

export function Providers({ config, walletConnectId, children }: { config: PublicConfig; walletConnectId: string | null; children: React.ReactNode }) {
  const [{ wagmi, query }] = useState(() => {
    const chain = defineChain({
      id: config.chainId, name: config.chainName, nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: { default: { http: [config.rpcUrl] } }, testnet: true,
      ...(config.explorerUrl ? { blockExplorers: { default: { name: "Explorer", url: config.explorerUrl } } } : {}),
    });
    type OkxWindow = { okxwallet?: unknown };
    const okx = injected({ target: { id: "okxWallet", name: "OKX Wallet", provider: ((w: OkxWindow | undefined) => w?.okxwallet) as never } });
    return {
      query: new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1 } } }),
      // Other installed wallets (MetaMask and the rest) are discovered through EIP-6963.
      wagmi: createConfig({
        chains: [chain], transports: { [chain.id]: http(config.rpcUrl) }, ssr: true,
        connectors: [okx, injected(), ...(walletConnectId && typeof window !== "undefined" ? [walletConnect({ projectId: walletConnectId, metadata: { name: APP_NAME, description: "Token launches on X Layer", url: window.location.origin, icons: [`${window.location.origin}/icon.svg`] } })] : [])],
      }),
    };
  });
  const cfg = useMemo(() => ({ ...config, walletConnect: !!walletConnectId }), [config, walletConnectId]);
  return (
    <ConfigCtx value={cfg}><WagmiProvider config={wagmi}><QueryClientProvider client={query}><Toasts><AccountProvider>{children}</AccountProvider></Toasts></QueryClientProvider></WagmiProvider></ConfigCtx>
  );
}

function AccountProvider({ children }: { children: React.ReactNode }) {
  const cfg = useConfig();
  const qc = useQueryClient();
  const wallet = useConnection();
  const { mutateAsync: disconnect } = useDisconnect();
  const { mutateAsync: sign } = useSignMessage();
  const [connectOpen, setConnectOpen] = useState(false);
  const { data } = useQuery({ queryKey: ["session"], queryFn: () => api<{ session: Session | null }>("/api/auth/session"), staleTime: 60_000 });
  const session = data?.session ?? null;
  const setSession = useCallback(async (s: Session | null) => {
    // A session check still in flight would otherwise overwrite this with an older answer.
    await qc.cancelQueries({ queryKey: ["session"] });
    qc.setQueryData(["session"], { session: s });
    for (const k of ["watchlist", "alerts", "notifications"]) void qc.invalidateQueries({ queryKey: [k] });
  }, [qc]);

  const walletAddress = wallet.status === "connected" ? wallet.address : null;
  const address = walletAddress ?? (session?.type === "demo" ? session.address : null);
  const signedIn = !!address && session?.address.toLowerCase() === address.toLowerCase();
  const pending = useRef<Promise<Address> | null>(null);

  const ensureSession = useCallback(async () => {
    if (!address) { setConnectOpen(true); throw new Error("Connect a wallet first."); }
    if (signedIn) return address;
    pending.current ??= (async () => {
      const { message } = await api<{ message: string }>("/api/auth/session", { json: { action: "challenge", address } });
      const signature = await sign({ message, account: address });
      const r = await api<{ session: Session }>("/api/auth/session", { json: { action: "verify", address, signature } });
      await setSession(r.session);
      return address;
    })().finally(() => { pending.current = null; });
    return pending.current;
  }, [address, signedIn, sign, setSession]);

  const startDemo = useCallback(async () => {
    if (walletAddress) await disconnect({});
    await setSession((await api<{ session: Session }>("/api/auth/session", { json: { action: "demo" } })).session);
  }, [walletAddress, disconnect, setSession]);
  const signOut = useCallback(async () => {
    if (walletAddress) await disconnect({});
    await api("/api/auth/session", { method: "DELETE" });
    await setSession(null);
  }, [walletAddress, disconnect, setSession]);

  const value: Account = {
    address, kind: walletAddress ? "wallet" : address ? "demo" : null, signedIn, wrongNetwork: !!walletAddress && wallet.chainId !== cfg.chainId,
    ensureSession, startDemo, signOut, connectOpen, setConnectOpen,
  };
  return <AccountCtx value={value}>{children}</AccountCtx>;
}

function Toasts({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-2), { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 7000);
  }, []);
  return (
    <ToastCtx value={push}>
      {children}
      <div aria-live="polite" className="fixed inset-x-4 bottom-20 lg:bottom-4 z-50 flex flex-col items-end gap-2 pointer-events-none">
        {items.map((t) => (
          <div key={t.id} role="status" className={`pointer-events-auto max-w-sm rounded-[6px] border bg-surface px-4 py-3 text-[14px] shadow-lg break-words ${t.tone === "bad" ? "border-rust text-rust" : t.tone === "good" ? "border-leaf text-leaf" : "border-line"}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx>
  );
}

/** Polls notifications and shows new ones as they arrive. */
export function useNotifications() {
  const { signedIn, address } = useAccountCtx();
  const toast = useToast();
  const seen = useRef<Set<string> | null>(null);
  const q = useQuery({ queryKey: ["notifications", address], enabled: signedIn, refetchInterval: 15_000, queryFn: () => api<{ items: import("@/lib/types").NotificationItem[] }>("/api/notifications") });
  useEffect(() => { seen.current = null; }, [address]);
  useEffect(() => {
    if (!q.data) return;
    if (seen.current) for (const n of q.data.items) if (!seen.current.has(n.id)) toast(n.message, "good");
    seen.current = new Set(q.data.items.map((n) => n.id));
  }, [q.data, toast]);
  return q.data?.items ?? [];
}
/** Message suitable for showing to a person, from anything thrown by a wallet, viem or our API. */
export function errorText(e: unknown): string {
  const x = e as { shortMessage?: string; message?: string; name?: string; walk?: (f: (e: unknown) => boolean) => { data?: { errorName?: string } } | null };
  if (/user rejected|user denied|rejected the request/i.test(`${x?.message}`)) return "You declined the request in your wallet.";
  const name = x?.walk?.((c) => !!(c as { data?: { errorName?: string } })?.data?.errorName)?.data?.errorName;
  const known: Record<string, string> = {
    Slippage: "The price moved past your slippage limit. Review the trade and try again.", InvalidPermit: "Permit verification failed on-chain: the terms do not match what was signed.", PermitExpired: "This permit has expired. Request a new one.",
    PermitAlreadyUsed: "This permit has already been used.", WalletLimit: "That would exceed this launch's wallet limit.", NotEnoughShares: "Not enough shares left.", AlreadyGraduated: "This launch has graduated. Refresh to trade in the pool.",
    NothingToClaim: "There is nothing to claim yet.", ZeroAmount: "That amount is too small.", Expired: "The transaction took too long. Try again.",
  };
  if (name) return known[name] ?? `The contract rejected this: ${name}.`;
  if (/insufficient funds/i.test(`${x?.message}`)) return "This wallet does not have enough OKB for the amount plus network fees.";
  return x?.shortMessage ?? x?.message ?? "Something went wrong. Try again.";
}
