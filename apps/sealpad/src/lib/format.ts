import type { CheckStatus, RiskLevel, SealStatus } from '@sealpad/core';

export type Tone = 'good' | 'warn' | 'bad' | 'none';

export const CHECK_LABEL: Record<CheckStatus, [string, Tone]> = {
  pass: ['Pass', 'good'],
  failed: ['Failed', 'bad'],
  'not-checked': ['Not checked', 'none'],
};

export function sealLabel(seal: SealStatus | 'none', walletTie: string): [string, Tone] {
  if (seal === 'none') return ['No seal', 'none'];
  if (seal === 'failed') return ['Seal failed', 'bad'];
  if (seal === 'incomplete') return ['Not fully checked', 'warn'];
  return walletTie === 'tied' ? ['Valid seal', 'good'] : ['Valid seal, signer not tied to wallet', 'warn'];
}

export const RISK_LABEL: Record<RiskLevel, [string, Tone]> = {
  ok: ['OK', 'good'],
  caution: ['Caution', 'warn'],
  high: ['High risk', 'bad'],
  'not-checked': ['Not checked', 'none'],
};

const digits = (x: number) =>
  x !== 0 && Math.abs(x) < 0.01
    ? { maximumSignificantDigits: 3, maximumFractionDigits: 20 }
    : { maximumFractionDigits: 2 };

export const usd = (x?: number) =>
  x === undefined ? undefined : `$${x.toLocaleString('en-US', x >= 1000 ? { maximumFractionDigits: 0 } : digits(x))}`;
export const sol = (x?: number) =>
  x === undefined ? undefined : `${x.toLocaleString('en-US', digits(x))} SOL`;
export const percent = (x?: number) => (x === undefined ? undefined : `${x > 0 ? '+' : ''}${x.toFixed(1)}%`);

export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'unknown';
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  return `${(seconds / 3600).toFixed(1)} hours`;
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-6)}`;
