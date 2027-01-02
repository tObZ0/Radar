import type { ChainCoin, Holders } from './chain';
import type { Market } from './market';

export type RiskLevel = 'ok' | 'caution' | 'high' | 'not-checked';
export interface RiskFlag {
  id: string;
  title: string;
  level: RiskLevel;
  summary: string;
}

export const RISK_LIMITS = {
  liquidityUsd: { high: 1_000, caution: 10_000 },
  top10Share: { high: 0.5, caution: 0.25 },
} as const;

/** Token-2022 extensions that let someone interfere with holders. */
const DANGEROUS: Record<number, string> = {
  1: 'transfer fees',
  6: 'accounts that can start frozen',
  9: 'tokens that cannot be transferred',
  12: 'a permanent delegate who can move or burn anyone’s tokens',
  14: 'a transfer hook that can block transfers',
  26: 'a switch that pauses all transfers',
};

const allZero = (b: Uint8Array) => b.every((x) => x === 0);

function activeDangers(coin: ChainCoin): string[] {
  return coin.extensions.flatMap(({ type, data }) => {
    const label = DANGEROUS[type];
    if (!label) return [];
    if (type === 6 && data[0] !== 2) return [];
    if (type === 12 && allZero(data)) return [];
    // authority and program both unset: inert for good
    if (type === 14 && allZero(data)) return [];
    // config authority unset and both fee rates zero: inert for good
    if (type === 1 && allZero(data.subarray(0, 32)) && data[88] === 0 && data[89] === 0 && data[106] === 0 && data[107] === 0)
      return [];
    return [label];
  });
}

export function riskFlags(
  coin: ChainCoin | undefined,
  market: Market | undefined,
  holders: Holders | undefined,
): RiskFlag[] {
  const flag = (id: string, title: string, level: RiskLevel, summary: string): RiskFlag => ({
    id,
    title,
    level,
    summary,
  });
  const unread = (id: string, title: string) =>
    flag(id, title, 'not-checked', 'Solana could not be read.');
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

  const dangers = coin ? activeDangers(coin) : [];
  const { high, caution } = RISK_LIMITS.liquidityUsd;
  const usd = market?.liquidityUsd;
  const liquidity =
    usd !== undefined
      ? flag(
          'liquidity',
          'Liquidity',
          usd < high ? 'high' : usd < caution ? 'caution' : 'ok',
          `$${Math.round(usd).toLocaleString('en-US')} in the deepest pool.`,
        )
      : market?.liquiditySol !== undefined
        ? flag(
            'liquidity',
            'Liquidity',
            market.liquiditySol < 1 ? 'high' : 'caution',
            `${market.liquiditySol.toFixed(3)} SOL in the launch curve.`,
          )
        : flag('liquidity', 'Liquidity', 'not-checked', 'No liquidity figure is available.');

  const limits = RISK_LIMITS.top10Share;
  return [
    !coin
      ? unread('mint-authority', 'Mint authority')
      : coin.mintAuthority
        ? flag('mint-authority', 'Mint authority', 'high', `${coin.mintAuthority} can create more tokens.`)
        : flag('mint-authority', 'Mint authority', 'ok', 'Revoked. No more tokens can be created.'),
    !coin
      ? unread('freeze-authority', 'Freeze authority')
      : coin.freezeAuthority
        ? flag('freeze-authority', 'Freeze authority', 'high', `${coin.freezeAuthority} can freeze holders’ tokens.`)
        : flag('freeze-authority', 'Freeze authority', 'ok', 'Revoked. Tokens cannot be frozen.'),
    liquidity,
    holders
      ? flag(
          'top-holders',
          'Top holders',
          holders.top10Share > limits.high ? 'high' : holders.top10Share > limits.caution ? 'caution' : 'ok',
          `The ten largest wallets hold ${pct(holders.top10Share)}. The launch curve is left out.`,
        )
      : flag('top-holders', 'Top holders', 'not-checked', 'The holder list could not be read.'),
    !coin
      ? unread('token-rules', 'Token rules')
      : dangers.length
        ? flag('token-rules', 'Token rules', 'high', `The token has ${dangers.join(', ')}.`)
        : flag('token-rules', 'Token rules', 'ok', 'No rules that restrict or tax transfers.'),
    !coin
      ? unread('metadata', 'Name and image')
      : coin.metadataProblem
        ? flag('metadata', 'Name and image', 'not-checked', coin.metadataProblem)
        : coin.updateAuthority
          ? flag('metadata', 'Name and image', 'caution', `${coin.updateAuthority} can still change them.`)
          : flag('metadata', 'Name and image', 'ok', 'Locked.'),
  ];
}
