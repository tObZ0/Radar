import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { spritePng } from "@/lib/server/avatar";
import { ApiError, route } from "@/lib/server/http";
import { getToken } from "@/lib/server/repo";

const font = (weight: string) => readFile(path.join(process.cwd(), `node_modules/geist/dist/fonts/geist-sans/Geist-${weight}.ttf`));

/** The wide picture shown when a token page is shared. */
export const GET = route<{ params: Promise<{ slug: string }> }>(async (_req, ctx) => {
  const token = await getToken((await ctx.params).slug);
  if (!token) throw new ApiError(404, "That token was not found.");
  const [png, bold, medium] = await Promise.all([spritePng(token.sprite), font("Bold"), font("Medium")]);
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: token.sprite.bg, color: "#11131c", fontFamily: "Geist" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`data:image/png;base64,${png.toString("base64")}`} width={520} height={520} alt="" style={{ margin: "55px 0 55px 50px" }} />
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 540, marginLeft: 30 }}>
        <div style={{ display: "flex", fontSize: token.name.length > 16 ? 58 : 76, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{token.name}</div>
        <div style={{ display: "flex", marginTop: 18, fontSize: 32, fontWeight: 700 }}>${token.ticker}{token.isExample ? "  ·  Example" : ""}</div>
        <div style={{ display: "flex", marginTop: 22, fontSize: 30, lineHeight: 1.35 }}>{token.tagline}</div>
        <div style={{ display: "flex", marginTop: 34, alignSelf: "flex-start", background: "#c8f560", borderRadius: 99, padding: "14px 28px", fontSize: 28, fontWeight: 700 }}>Chat with its agent on Sprylo</div>
      </div>
    </div>,
    { width: 1200, height: 630, headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
      fonts: [{ name: "Geist", data: bold, weight: 700 }, { name: "Geist", data: medium, weight: 500 }] },
  );
});
