/** Public constants. Nothing secret belongs in this file. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
export const PONS_URL = "https://ponsfamily.com/launchpad";
export const PONS_LAUNCH_URL = process.env.NEXT_PUBLIC_PONS_LAUNCH_URL || `${PONS_URL}/create`;

export const ponsTokenUrl = (address: string) => `${PONS_URL}/${address}`;

// name, ticker and story match the Pons launch form, so nothing is cut off there.
export const LIMITS = {
  message: 500,
  name: 32,
  ticker: 10,
  tagline: 100,
  story: 256,
  personality: 200,
  trait: 20,
  traits: 4,
  avatarDescription: 300,
  greeting: 240,
  suggestion: 60,
  suggestions: 3,
} as const;

/** A token counts as "New" for this long after it is published. */
export const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** The site's X account, and (optional, set after launch) the $SPRYLO contract. */
export const X_URL = process.env.NEXT_PUBLIC_X_URL || "https://x.com/sprylo_ai";
export const SPRYLO_ADDRESS = process.env.NEXT_PUBLIC_SPRYLO_ADDRESS || "";

export const REPORT_REASONS = ["Copies a real person, company or token", "Scam or false promises", "Hateful, sexual or harmful", "This is my token, and I didn't list it", "Something else"] as const;

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const isNew = (createdAt: number, now = Date.now()) => now - createdAt < NEW_WINDOW_MS;
