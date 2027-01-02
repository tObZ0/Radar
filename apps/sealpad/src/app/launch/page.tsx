import type { Metadata } from 'next';
import { LaunchView } from '@/components/launch/launch-view';
import { DEFAULT_NETWORK, LAUNCH_ALLOWED } from '@/lib/site';

export const metadata: Metadata = { title: 'Launch' };

export default function LaunchPage() {
  return (
    <>
      <h1>Launch a coin</h1>
      {LAUNCH_ALLOWED ? (
        <>
          <p>
            This launches on Solana {DEFAULT_NETWORK}.
            {DEFAULT_NETWORK === 'devnet' && ' Devnet coins are for testing and have no value.'}
          </p>
          <LaunchView />
        </>
      ) : (
        <p>Mainnet launches are turned off on this site.</p>
      )}
    </>
  );
}
