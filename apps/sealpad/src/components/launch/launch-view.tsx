'use client';
import { useEffect, useState } from 'react';
import { loadDraft, saveDraft, type Draft } from '@/lib/draft';
import { DEFAULT_NETWORK } from '@/lib/site';
import { AddressStep } from './address-step';
import { PublishStep } from './publish-step';
import { SealStep } from './seal-step';
import { useWallet, WalletPicker, WalletProvider } from './wallet';

export function LaunchView() {
  return (
    <WalletProvider>
      <Steps />
    </WalletProvider>
  );
}

function Steps() {
  const { address } = useWallet();
  const [draft, setDraft] = useState<Draft>();
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const d = loadDraft();
    if (d?.network === DEFAULT_NETWORK) setDraft(d);
    setLoaded(true);
  }, []);

  function update(next: Draft | undefined) {
    saveDraft(next);
    setDraft(next);
  }
  if (!loaded) return null;

  return (
    <>
      <section className="section">
        <h2>1. Creator wallet</h2>
        <WalletPicker />
      </section>
      {!draft ? (
        address && <SealStep key={address} creator={address} onSealed={update} />
      ) : (
        <>
          <AddressStep draft={draft} onChange={update} />
          {(draft.mintSecret || draft.launchedMint) && <PublishStep draft={draft} onChange={update} />}
          {!draft.launchedMint && (
            <button
              onClick={() => {
                if (confirm('Discard this seal and the address search?')) update(undefined);
              }}
            >
              Discard and start over
            </button>
          )}
        </>
      )}
    </>
  );
}
