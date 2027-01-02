'use client';
import { isAddress } from '@sealpad/core';
import type { Transaction } from '@solana/web3.js';
import { getWallets } from '@wallet-standard/app';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_NETWORK } from '@/lib/site';

/*
 * Talks to browser wallets through the Wallet Standard, which Phantom, Solflare,
 * Backpack and others support. Written out here because the usual React adapter
 * brings in a large mobile stack, and this page holds signing keys.
 */
type StandardWallet = ReturnType<ReturnType<typeof getWallets>['get']>[number];
type Account = StandardWallet['accounts'][number];

interface Features {
  'standard:connect'?: { connect(input?: { silent?: boolean }): Promise<{ accounts: readonly Account[] }> };
  'standard:disconnect'?: { disconnect(): Promise<void> };
  'standard:events'?: { on(event: 'change', listener: (change: { accounts?: readonly Account[] }) => void): () => void };
  'solana:signMessage'?: {
    signMessage(input: { account: Account; message: Uint8Array }): Promise<readonly { signature: Uint8Array }[]>;
  };
  'solana:signTransaction'?: {
    signTransaction(input: { account: Account; transaction: Uint8Array; chain: string }): Promise<
      readonly { signedTransaction: Uint8Array }[]
    >;
  };
}
const featuresOf = (w: StandardWallet) => w.features as Features;
const CHAIN = `solana:${DEFAULT_NETWORK}`;
const usable = (w: StandardWallet) =>
  Boolean(featuresOf(w)['standard:connect'] && featuresOf(w)['solana:signTransaction']) &&
  w.chains.some((c) => c.startsWith('solana:'));
const LAST_WALLET = 'sealpad-wallet';

interface WalletState {
  wallets: StandardWallet[];
  name?: string;
  address?: string;
  connecting: boolean;
  error?: string;
  connect(w: StandardWallet, silent?: boolean): Promise<void>;
  disconnect(): Promise<void>;
  signMessage?: (message: Uint8Array) => Promise<Uint8Array>;
  signTransaction?: (tx: Transaction) => Promise<Transaction>;
}
const Context = createContext<WalletState | undefined>(undefined);

export function useWallet(): WalletState {
  const state = useContext(Context);
  if (!state) throw new Error('useWallet needs WalletProvider');
  return state;
}

const remember = (name?: string) => {
  try {
    if (name) localStorage.setItem(LAST_WALLET, name);
    else localStorage.removeItem(LAST_WALLET);
  } catch {
    // Storage is blocked: the visitor just connects again next time.
  }
};
const remembered = () => {
  try {
    return localStorage.getItem(LAST_WALLET);
  } catch {
    return null;
  }
};

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<StandardWallet[]>([]);
  const [active, setActive] = useState<{ wallet: StandardWallet; account: Account }>();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string>();

  const connect = useCallback(async (wallet: StandardWallet, silent = false) => {
    setError(undefined);
    setConnecting(true);
    try {
      const { accounts } = await featuresOf(wallet)['standard:connect']!.connect(silent ? { silent } : undefined);
      const account = accounts.find((a) => isAddress(a.address));
      if (account) {
        setActive({ wallet, account });
        remember(wallet.name);
      } else if (!silent) setError('The wallet did not share a Solana account.');
    } catch (e) {
      if (!silent) setError((e as Error).message || 'The wallet did not connect.');
    } finally {
      setConnecting(false);
    }
  }, []);

  useEffect(() => {
    const registry = getWallets();
    let resumed = false;
    const refresh = () => {
      const list = registry.get().filter(usable);
      setWallets(list);
      const last = list.find((w) => w.name === remembered());
      if (last && !resumed) {
        resumed = true;
        void connect(last, true);
      }
    };
    refresh();
    const off = [registry.on('register', refresh), registry.on('unregister', refresh)];
    return () => off.forEach((f) => f());
  }, [connect]);

  // Follow account switches made inside the wallet.
  const wallet = active?.wallet;
  useEffect(
    () =>
      wallet &&
      featuresOf(wallet)['standard:events']?.on('change', ({ accounts }) => {
        if (!accounts) return;
        const account = accounts.find((a) => isAddress(a.address));
        setActive(account ? { wallet, account } : undefined);
      }),
    [wallet],
  );

  const value = useMemo<WalletState>(() => {
    const messages = active && featuresOf(active.wallet)['solana:signMessage'];
    return {
      wallets,
      name: active?.wallet.name,
      address: active?.account.address,
      connecting,
      error,
      connect,
      async disconnect() {
        remember();
        setActive(undefined);
        if (active) await featuresOf(active.wallet)['standard:disconnect']?.disconnect().catch(() => undefined);
      },
      signMessage:
        messages &&
        (async (message) => {
          const [out] = await messages.signMessage({ account: active.account, message });
          if (!out) throw new Error('The wallet did not sign.');
          return Uint8Array.from(out.signature);
        }),
      signTransaction:
        active &&
        (async (tx) => {
          const { Transaction } = await import('@solana/web3.js');
          const [out] = await featuresOf(active.wallet)['solana:signTransaction']!.signTransaction({
            account: active.account,
            transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
            chain: CHAIN,
          });
          if (!out) throw new Error('The wallet did not sign.');
          return Transaction.from(out.signedTransaction);
        }),
    };
  }, [active, wallets, connecting, error, connect]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function WalletPicker() {
  const { wallets, name, address, connecting, error, connect, disconnect } = useWallet();
  return (
    <>
      {error && <p className="notice bad" role="alert">{error}</p>}
      {address ? (
        <div className="row">
          <p>Creator wallet: <span className="mono" data-testid="creator">{address}</span></p>
          <button onClick={() => void disconnect()}>Disconnect {name}</button>
        </div>
      ) : !wallets.length ? (
        <p>No Solana wallet was found in this browser. Install one, then reload this page.</p>
      ) : (
        <div className="row">
          {wallets.map((w) => (
            <button key={w.name} disabled={connecting} onClick={() => void connect(w)}>Connect {w.name}</button>
          ))}
        </div>
      )}
    </>
  );
}
