import { isAddress } from '@sealpad/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CoinView } from '@/components/coin-view';
import { shortAddress } from '@/lib/format';
import { toNetwork } from '@/lib/site';

type Props = {
  params: Promise<{ mint: string }>;
  searchParams: Promise<{ network?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Coin ${shortAddress((await params).mint)}` };
}

export default async function CoinPage({ params, searchParams }: Props) {
  const { mint } = await params;
  if (!isAddress(mint)) notFound();
  const network = toNetwork((await searchParams).network);
  return <CoinView key={`${network}/${mint}`} mint={mint} network={network} />;
}
