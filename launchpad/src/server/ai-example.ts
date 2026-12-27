import "server-only";
import type { Suggestion } from "@/lib/types";
import type { ChatMessage } from "./ai";

// Rule-based stand-in for demo mode when no API key is set. The UI labels its answers as example
// output. It reads keywords; it does not understand the project.
const STOP = new Set("a an and are as at be build building by can for from has have help helps i in into is it its let lets make makes my new of on or our people platform project so that the their them they this to token tokens us use used users using want wants we which who will with would you your".split(" "));
const cap = (w: string) => w[0].toUpperCase() + w.slice(1).toLowerCase();

export function exampleAssistant(messages: ChatMessage[], draft: Partial<Suggestion> | null): { reply: string; suggestion: Suggestion } {
  const ask = messages[messages.length - 1].content;
  const text = ask.toLowerCase();
  const revising = messages.length > 1 && !!draft?.name;
  const words = (ask.match(/[A-Za-z]{4,}/g) ?? []).filter((w) => !STOP.has(w.toLowerCase()));
  const base = words[0] ? cap(words[0]) : "Meridian";
  const s: Suggestion = revising
    ? { name: draft!.name!, symbol: draft!.symbol ?? "TOKEN", description: draft!.description ?? "", launchType: draft!.launchType ?? "taxfree", quote: draft!.quote ?? "OKB", buyTaxPct: draft!.buyTaxPct ?? 0, sellTaxPct: draft!.sellTaxPct ?? 0, walletLimitShares: draft!.walletLimitShares ?? 0, reasons: { naming: "", launchType: "", tax: "" } }
    : { name: `${base} Works`.slice(0, 32), symbol: base.toUpperCase().replace(/[AEIOU]/g, (v, i) => (i ? "" : v)).slice(0, 5).padEnd(3, "X"), description: "", launchType: "taxfree", quote: "OKB", buyTaxPct: 0, sellTaxPct: 0, walletLimitShares: 0, reasons: { naming: "", launchType: "", tax: "" } };
  const changed: string[] = [];
  if (!revising) {
    const first = ask.trim().replace(/\s+/g, " ").replace(/^(we are|we're|i am|i'm|we|i)\s+/i, "");
    s.description = `${s.name} is a project to ${/^(build|creat|mak|run|develop)/i.test(first) ? first[0].toLowerCase() + first.slice(1) : `deliver the following: ${first}`}`.slice(0, 480);
    if (!/[.!?]$/.test(s.description)) s.description += ".";
  }
  const pick = (kind: Suggestion["launchType"]) => { if (s.launchType !== kind) changed.push("the launch type"); s.launchType = kind; };
  if (/\bfair\b|same price|equal|fixed price|wallet limit/.test(text)) pick("fair");
  else if (/no tax|tax.?free|without tax|remove.{0,12}tax/.test(text)) pick("taxfree");
  else if (/dividend|reward|holders? (get|earn|receive)|revenue|share.{0,20}holders|\btax/.test(text)) pick("taxed");
  if (s.launchType === "taxed") {
    const pct = [...text.matchAll(/(\d+)\s?%/g)].map((m) => Math.min(5, Math.max(1, Number(m[1]))));
    const [b, l] = [text.match(/buy[^%\d]{0,20}(\d+)\s?%|(\d+)\s?% (?:on )?buy/), text.match(/sell[^%\d]{0,20}(\d+)\s?%|(\d+)\s?% (?:on )?sell/)];
    const at = (m: RegExpMatchArray | null) => (m ? Math.min(5, Math.max(1, Number(m[1] ?? m[2]))) : undefined);
    const lowerIt = /lower|less|reduce/.test(text) && !pct.length;
    s.buyTaxPct = at(b) ?? (b || l ? s.buyTaxPct || 2 : pct[0]) ?? (lowerIt ? Math.max(1, (s.buyTaxPct || 2) - 1) : s.buyTaxPct || 2);
    s.sellTaxPct = at(l) ?? (b || l ? s.sellTaxPct || 2 : pct[1] ?? pct[0]) ?? (lowerIt ? Math.max(1, (s.sellTaxPct || 2) - 1) : s.sellTaxPct || 2);
    s.walletLimitShares = 0;
    if (pct.length || lowerIt) changed.push("the tax");
  } else { s.buyTaxPct = 0; s.sellTaxPct = 0; }
  if (s.launchType === "fair") { const n = text.match(/(\d+)\s*shares/); s.walletLimitShares = n ? Math.min(1000, Number(n[1])) : s.walletLimitShares || 50; if (n) changed.push("the wallet limit"); } else s.walletLimitShares = 0;
  const named = ask.match(/(?:name|call)(?: it| the project)?(?: to| should be)?[:\s]+["“]?([A-Za-z0-9][A-Za-z0-9 ]{1,30}?)["”]?(?:[.,!]|$| and )/i);
  if (named) { s.name = named[1].trim(); changed.push("the name"); if (!/ticker|symbol/.test(text)) s.symbol = s.name.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5); }
  const tick = ask.match(/(?:ticker|symbol)(?: to| should be)?[:\s]+["“$]?([A-Za-z0-9]{2,10})/i);
  if (tick) { s.symbol = tick[1].toUpperCase(); changed.push("the ticker"); }
  if (/short(er|en)|brief|concise/.test(text) && s.description.length > 60) { const cut = s.description.split(/(?<=[.!?])\s/)[0]; s.description = cut.length <= 160 ? cut : `${cut.slice(0, 150).replace(/\s\S*$/, "")}.`; changed.push("the description"); }
  if (s.description.length < 20) s.description = `${s.name} is an early-stage project. Add a sentence on what it does.`;
  s.reasons = {
    naming: `“${s.name}” takes a word from your description so people can connect the token to the project.`,
    launchType: { taxfree: "A tax-free curve is the simplest structure: price follows demand and pool trades carry no token tax.", taxed: "A taxed curve fits because you mentioned rewarding holders. Pool tax is paid to them in the pricing token.", fair: "A Fair Launch fits because everyone pays the same price per share, and a wallet limit spreads the sale out." }[s.launchType],
    tax: s.launchType === "taxed" ? `${s.buyTaxPct}% on buys and ${s.sellTaxPct}% on sells funds holder dividends. Higher rates discourage trading.` : "No token tax applies to this launch type.",
  };
  const uniq = [...new Set(changed)];
  return { reply: revising ? (uniq.length ? `I updated ${uniq.join(" and ")} and kept the rest.` : "I could not match that to a setting, so the draft is unchanged. Try naming the field, such as “set sell tax to 3%”.") : "Here is a first draft. Tell me what to change, or apply it to the form.", suggestion: s };
}
