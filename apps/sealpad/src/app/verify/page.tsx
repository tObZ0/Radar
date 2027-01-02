import type { Metadata } from 'next';
import { VerifyView } from '@/components/verify-view';

export const metadata: Metadata = { title: 'Verify' };

export default function VerifyPage() {
  return (
    <>
      <h1>Verify a seal</h1>
      <p>Look up a coin by address, or check a saved record. The checks run in your browser.</p>
      <VerifyView />
    </>
  );
}
