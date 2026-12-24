import { ImageResponse } from "next/og";

export const alt = "Stockpot — Launch a token. Fill its pot. Loyal holders get ZEC, paid privately.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-static";

/** Social preview: the site's type-only style, white background, green pot ink, gold ZEC accent. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: "72px 84px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 56, height: 56, borderRadius: 14, background: "#16201b", display: "flex", alignItems: "center", justifyContent: "center", gap: 3, paddingTop: 8 }}>
            <div style={{ width: 15, height: 22, borderRadius: 3, background: "#16876f" }} />
            <div style={{ width: 10, height: 22, borderRadius: 3, background: "#d69a12" }} />
            <div style={{ width: 6, height: 22, borderRadius: 3, background: "#3f63b8" }} />
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, color: "#16201b", letterSpacing: -1 }}>Stockpot</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 800, lineHeight: 1.04, letterSpacing: -2.5, color: "#16201b" }}>
          <div>Launch a token.</div>
          <div>Fill its pot.</div>
          <div style={{ color: "#0f5c4d" }}>Loyal holders get ZEC,</div>
          <div style={{ color: "#0f5c4d" }}>paid privately.</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: "#5f6b64" }}>
          <div>Hourly · top 100 holders · shielded payouts</div>
          <div style={{ color: "#16201b", fontWeight: 700 }}>stockpott.xyz</div>
        </div>
      </div>
    ),
    size,
  );
}
