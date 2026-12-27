import { z } from "zod";

// Limits match LaunchFactory._validate where the contract enforces them.
export const LIMITS = { name: 32, symbolMin: 2, symbol: 10, description: 600, update: 500, aiMessage: 1500, imageBytes: 200_000 } as const;
const printable = /^[^\p{C}]*$/u;
const bytes = (s: string) => new TextEncoder().encode(s).length;

export const launchSchema = z.object({
  kind: z.enum(["taxfree", "taxed", "fair"]),
  name: z.string().trim().min(2, "Enter a name").refine((s) => bytes(s) <= LIMITS.name, `Use at most ${LIMITS.name} characters`).regex(printable, "Remove special control characters"),
  symbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/, "Use 2 to 10 letters or numbers"),
  description: z.string().trim().min(20, "Write at least 20 characters").max(LIMITS.description, `Use at most ${LIMITS.description} characters`).regex(/^[^\p{Cs}\p{Cn}\p{Co}\u0000-\u0008\u000b-\u001f]*$/u, "Remove special control characters"),
  website: z.string().trim().max(200).refine((s) => { if (!s) return true; try { return new URL(s).protocol === "https:"; } catch { return false; } }, "Use a full https:// address").optional(),
  image: z.string().regex(/^[0-9a-f]{64}$/, "Upload the image again").nullish(),
  quote: z.string().min(1).max(20),
  buyTaxPct: z.number().int("Use a whole percentage").min(1, "Choose 1% to 5%").max(5, "Choose 1% to 5%").default(1),
  sellTaxPct: z.number().int("Use a whole percentage").min(1, "Choose 1% to 5%").max(5, "Choose 1% to 5%").default(1),
  walletLimitShares: z.number().int("Use a whole number").min(0).max(1000, "There are 1,000 shares in total").default(0),
});
export type LaunchDraft = z.infer<typeof launchSchema>;

export const alertSchema = z.object({
  token: z.string(), type: z.enum(["progress", "graduation", "price_up", "price_down"]), threshold: z.number().min(0).max(1000).default(0),
}).superRefine((a, c) => {
  if (a.type === "progress" && (a.threshold < 1 || a.threshold > 99)) c.addIssue({ code: "custom", message: "Choose 1% to 99%" });
  if (a.type === "price_up" && a.threshold < 1) c.addIssue({ code: "custom", message: "Choose at least 1%" });
  if (a.type === "price_down" && (a.threshold < 1 || a.threshold > 99)) c.addIssue({ code: "custom", message: "Choose 1% to 99%" });
});
