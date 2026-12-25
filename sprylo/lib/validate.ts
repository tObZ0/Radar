import { z } from "zod";
import { LIMITS } from "./config";
import { CATEGORIES, type LaunchCopy } from "./types";

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "").trim();
const text = (label: string, max: number) =>
  z.string({ error: `${label} is required.` }).transform(clean)
    .pipe(z.string().min(1, `${label} is required.`).max(max, `${label} can be at most ${max} characters.`));

export const messageSchema = text("A message", LIMITS.message);

/** What a creator may change by hand. */
export const editSchema = z.object({
  name: text("A name", LIMITS.name).pipe(z.string().regex(/^[A-Za-z0-9]+( [A-Za-z0-9]+)*$/, "Pons only allows plain letters, numbers and single spaces in a name.")),
  ticker: z.string().transform((t) => clean(t).replace(/^\$/, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{2,10}$/, "A ticker is 2 to 10 letters or numbers.")),
  story: text("A story", LIMITS.story),
  personality: text("A personality", LIMITS.personality),
  traits: z.array(text("A trait", LIMITS.trait)).min(1, "Add at least one trait.").max(LIMITS.traits, `Use at most ${LIMITS.traits} traits.`),
  category: z.enum(CATEGORIES),
});
export type LaunchEdit = z.infer<typeof editSchema>;

export const addressSchema = z.string().trim()
  .regex(/^0x[0-9a-fA-F]{40}$/, "That is not a contract address. It starts with 0x and has 42 characters.");

function clip(s: string, max: number) {
  const t = clean(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
}

/** Pons accepts only plain letters, digits and single spaces in names. */
export const toPonsName = (s: string) =>
  s.normalize("NFKD").replace(/[^A-Za-z0-9 ]/g, "").replace(/ +/g, " ").trim().slice(0, LIMITS.name).trim();

export const toTicker = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LIMITS.ticker);

/** Model output is untrusted too. Clamp it to the same limits people have. */
export function tidyLaunch(l: LaunchCopy): LaunchCopy | null {
  const name = toPonsName(l.name);
  let ticker = toTicker(l.ticker);
  if (ticker.length < 2) ticker = toTicker(name);
  const story = clip(l.story, LIMITS.story);
  if (!name || ticker.length < 2 || !story) return null;
  const traits = [...new Set(l.traits.map((t) => clean(t).slice(0, LIMITS.trait)).filter(Boolean))].slice(0, LIMITS.traits);
  return {
    name, ticker, story,
    tagline: clip(l.tagline || story, LIMITS.tagline),
    category: CATEGORIES.includes(l.category) ? l.category : "other",
    traits: traits.length ? traits : ["Curious"],
    personality: clip(l.personality || traits.join(", ") || "Curious and friendly.", LIMITS.personality),
    avatarDescription: clip(l.avatarDescription || name, LIMITS.avatarDescription),
    greeting: clip(l.greeting || `Hi, I'm ${name}.`, LIMITS.greeting),
    suggestions: l.suggestions.map((s) => clip(s, LIMITS.suggestion)).filter(Boolean).slice(0, LIMITS.suggestions),
  };
}
