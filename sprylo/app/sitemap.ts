import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { listTokens } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { tokens } = await listTokens({ limit: 5000 });
  return [
    ...["", "/explore", "/create", "/terms", "/privacy"].map((p) => ({ url: SITE_URL + p })),
    ...tokens.map((t) => ({ url: `${SITE_URL}/token/${t.slug}`, lastModified: new Date(t.createdAt) })),
  ];
}
