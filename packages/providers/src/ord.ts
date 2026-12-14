import { z } from "zod";
import { getJson, ProviderError } from "./http";

/**
 * Reference check against an `ord` server started with `--index-runes`
 * (ord's JSON API, `Accept: application/json`). Used by the integrity job to
 * compare our rune entries field by field. Self-host it: public ord servers
 * sit behind bot protection.
 */
const OrdRune = z.object({
  id: z.string(),
  mintable: z.boolean(),
  entry: z.object({
    block: z.number(),
    burned: z.union([z.number(), z.string()]).transform(String),
    divisibility: z.number(),
    etching: z.string(),
    mints: z.union([z.number(), z.string()]).transform(String),
    number: z.number(),
    premine: z.union([z.number(), z.string()]).transform(String),
    spaced_rune: z.string(),
    symbol: z.string().nullable(),
  }),
});
export type OrdRune = z.infer<typeof OrdRune>;

export class OrdClient {
  constructor(private readonly baseUrl: string) {}
  async rune(idOrName: string): Promise<OrdRune | null> {
    try {
      const j = await getJson(`${this.baseUrl.replace(/\/$/, "")}/rune/${encodeURIComponent(idOrName)}`, { provider: "ord", headers: { accept: "application/json" } });
      const p = OrdRune.safeParse(j);
      if (!p.success) throw new ProviderError("ord", "BAD_RESPONSE", "unexpected /rune response");
      return p.data;
    } catch (e) {
      if (e instanceof ProviderError && e.code === "NOT_FOUND") return null;
      throw e;
    }
  }
  async height(): Promise<number> {
    return getJson<number>(`${this.baseUrl.replace(/\/$/, "")}/blockheight`, { provider: "ord", headers: { accept: "application/json" } });
  }
}
