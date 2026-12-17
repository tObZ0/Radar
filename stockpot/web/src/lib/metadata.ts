/**
 * Project profile stored fully on-chain as a data: URI, so a launch needs no IPFS pinning service.
 * Anything read back is untrusted user input: render as text only, and only link http(s) URLs.
 */
export interface ProjectMetadata {
  description: string;
  category: string;
  website?: string;
  docs?: string;
  x?: string;
  logo?: string;
}

export const CATEGORIES = ["Infrastructure", "DeFi", "AI", "Payments", "Gaming", "Social", "Data", "Tooling", "Other"] as const;

const PREFIX = "data:application/json;base64,";

export function encodeMetadata(m: ProjectMetadata): string {
  const clean = Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === "string" && v.trim() !== ""));
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return PREFIX + btoa(bin);
}

export function decodeMetadata(uri: string | undefined): ProjectMetadata | null {
  if (!uri || !uri.startsWith(PREFIX)) return null;
  try {
    const bin = atob(uri.slice(PREFIX.length));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const raw = JSON.parse(json) as Record<string, unknown>;
    const str = (k: string, max: number) => (typeof raw[k] === "string" ? (raw[k] as string).slice(0, max) : undefined);
    return {
      description: str("description", 1000) ?? "",
      category: str("category", 40) ?? "Other",
      website: safeUrl(str("website", 200)),
      docs: safeUrl(str("docs", 200)),
      x: safeUrl(str("x", 200)),
      logo: safeUrl(str("logo", 300)),
    };
  } catch {
    return null;
  }
}

export function safeUrl(v: string | undefined): string | undefined {
  if (!v) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
