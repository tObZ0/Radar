/** Overview dashboard widgets, in default order. Persisted per user in preferences.dashboard.widgets. */
export const WIDGETS = [
  { id: "cast", name: "Block ring", description: "Live ring of the latest indexed blocks and their rune activity" },
  { id: "kpis", name: "Key metrics", description: "Index-wide 24h totals" },
  { id: "activity", name: "Onchain activity", description: "Hourly rune transactions, mints and transfers" },
  { id: "trending", name: "Trending runes", description: "24h activity against the prior 24h" },
  { id: "whales", name: "Largest transfers", description: "Biggest moves by share of supply, 24h" },
  { id: "etchings", name: "Latest etchings", description: "Newest runes etched onchain" },
  { id: "unusual", name: "Unusual activity", description: "Runes far above their baseline rate" },
  { id: "movers", name: "Market movers", description: "24h price change where market data exists" },
] as const;
export type WidgetId = (typeof WIDGETS)[number]["id"];
export const WIDGET_IDS = WIDGETS.map((w) => w.id) as [WidgetId, ...WidgetId[]];
