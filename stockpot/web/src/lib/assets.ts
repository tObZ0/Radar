/**
 * Basket asset presentation: fixed categorical slots and display names.
 * Palette validated with the dataviz validator on the card surface (#fffdf8):
 * lightness, chroma, CVD (worst adjacent ΔE 15.5) and normal-vision floors pass.
 * Slot 2 (gold) is below 3:1 contrast, so every basket view prints visible labels.
 * Slots follow the basket's own order (max 5 assets), never re-ranked.
 */
export const BASKET_SLOTS = ["#16876f", "#d69a12", "#3f63b8", "#cc5a2e", "#8a63c9"] as const;

/** Ink that reads on top of each slot when a share is printed inside a block. */
export const BASKET_SLOT_INK = ["#ffffff", "#16201b", "#ffffff", "#ffffff", "#ffffff"] as const;

const NAMES: Record<string, string> = {
  ETH: "Ether",
  NVDA: "NVIDIA",
  TSLA: "Tesla",
  AAPL: "Apple",
  MSFT: "Microsoft",
  AMZN: "Amazon",
  META: "Meta Platforms",
  GOOGL: "Alphabet",
  SPY: "S&P 500 ETF",
  QQQ: "Nasdaq-100 ETF",
  COIN: "Coinbase",
  HOOD: "Robinhood Markets",
};

/** Human name for a ticker. Mock testnet assets ("mNVDA") resolve to the underlying name, marked as mock. */
export function assetName(symbol: string): string {
  const mock = /^m[A-Z]{2,}$/.test(symbol);
  const base = mock ? symbol.slice(1) : symbol;
  const name = NAMES[base];
  if (!name) return symbol;
  return mock ? `${name} (mock)` : name;
}

export function slotColor(i: number): string {
  return BASKET_SLOTS[i % BASKET_SLOTS.length]!;
}

export function slotInk(i: number): string {
  return BASKET_SLOT_INK[i % BASKET_SLOT_INK.length]!;
}
