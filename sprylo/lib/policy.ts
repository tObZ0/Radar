/**
 * Names and claims Sprylo will not design or list: real people, companies and existing tokens,
 * and promises of profit. It catches obvious cases. The report button and /admin cover the rest.
 */
const NAMES = [
  "sprylo", "robinhood", "pons", "ponsfamily", "coinbase", "binance", "metamask", "uniswap", "opensea", "ethereum", "bitcoin", "solana", "tether",
  "elon", "elonmusk", "musk", "trump", "biden", "putin", "vitalik", "buterin", "tenev", "mrbeast", "kanye", "messi", "ronaldo", "taylorswift",
  "tesla", "spacex", "openai", "chatgpt", "anthropic", "google", "microsoft", "nvidia", "disney", "pokemon", "pikachu", "nintendo", "nike", "mcdonalds",
];
// Long enough that they never appear inside an ordinary word, so spacing and extra letters don't hide them.
const ANYWHERE = NAMES.filter((n) => n.length >= 7);
const TICKERS = ["SPRYLO", "PONS", "BTC", "ETH", "WETH", "SOL", "USDT", "USDC", "USDG", "HOOD", "TSLA", "NVDA"];
const CLAIMS = [
  /\b(guaranteed?|guarantees|risk[- ]?free|sure)\b[^.!?]{0,40}\b(profits?|returns?|gains?|income|money|\d+x)\b/i,
  /\b\d{2,}\s?x\b/i,
  /\b(profits?|returns?|gains)\b[^.!?]{0,20}\bguaranteed\b/i,
  /\b(get|make you|becom\w+) rich\b/i,
];

const plain = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "")
  .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/\$/g, "s");

function borrowsName(text: string) {
  const words = plain(text).split(/[^a-z]+/).filter(Boolean);
  const joined = words.join("");
  return words.some((w) => NAMES.includes(w) || NAMES.includes(w.replace(/s$/, ""))) || ANYWHERE.some((n) => joined.includes(n));
}

export const REAL_NAME = "Sprylo can't use the name of a real person, company or existing token. Pick something original.";
export const OFFICIAL = "Sprylo can't call a token official. Leave that word out.";
export const PROFIT = "Sprylo can't promise profits or returns. Take that part out.";

const claims = (...text: string[]) => (text.some((t) => CLAIMS.some((c) => c.test(t))) ? PROFIT : null);

/** Why this launch can't be used, or null when it is fine. */
export function launchIssue(l: { name: string; ticker: string; story: string; personality?: string; tagline?: string; greeting?: string }): string | null {
  if (/\bofficial\b/i.test(l.name)) return OFFICIAL;
  if (borrowsName(l.name) || TICKERS.includes(l.ticker.toUpperCase())) return REAL_NAME;
  return claims(l.name, l.story, l.tagline ?? "", l.personality ?? "", l.greeting ?? "");
}

/** The same check for a creator's own words, where naming the chain or Pons is normal. */
export function ideaIssue(idea: string): string | null {
  const text = idea.replace(/^(hi|hey|hello|ok|okay|yo|gm)?[\s,]*sprylo\b[\s,]*/i, "").replace(/\b(on|for|to|from)\s+(robinhood( chain)?|pons|sprylo|ethereum|solana)\b/gi, " ").replace(/\brobinhood chain\b/gi, " ");
  if (/\bofficial\b/i.test(text)) return OFFICIAL;
  if (borrowsName(text)) return REAL_NAME;
  return claims(text);
}
