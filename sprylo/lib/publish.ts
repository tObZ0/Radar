/** What the launch wallet signs to list a token. It names this draft, so it can't be reused for another. */
export const publishMessage = (p: { name: string; ticker: string; address: string; draftId: string }) =>
  `List my token on Sprylo\n\nToken: ${p.name} ($${p.ticker})\nContract: ${p.address.toLowerCase()}\nDraft: ${p.draftId}\n\nThis only proves I launched it. It is not a transaction, costs nothing and gives no access to my wallet.`;
