import type { Metadata } from 'next';
import { ScreenerView } from '@/components/screener-view';
import { toNetwork } from '@/lib/site';

export const metadata: Metadata = { title: 'Screener' };

export default async function ScreenerPage({ searchParams }: { searchParams: Promise<{ network?: string }> }) {
  const network = toNetwork((await searchParams).network);
  return (
    <>
      <h1>Screener</h1>
      <p>Coins published on Sealpad, with their seal, market data and risk flags. A seal is not a safety rating.</p>
      <ScreenerView key={network} network={network} />
    </>
  );
}
