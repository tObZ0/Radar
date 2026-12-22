import { ImageResponse } from "next/og";
import { FOOT, TOE } from "@/components/beast/footprint";
import { BEAST_NAME } from "@/lib/beast/name";

export const alt = `${BEAST_NAME}: One block. One step.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#f6e3b4", color: "#2c1230" }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 56 }}>
          <svg width="300" height="300" viewBox="0 0 12 12" fill="#2c1230">
            {FOOT.map((d) => <path key={d} d={d} />)}
            <path d={TOE} fill="#f7931a" />
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: BEAST_NAME.length > 7 ? 110 : 180, lineHeight: 1, letterSpacing: 0, WebkitTextStroke: "12px #2c1230" }}>{BEAST_NAME}</div>
            <div style={{ fontSize: 52, marginTop: 28, WebkitTextStroke: "2px #2c1230" }}>One block. One step.</div>
          </div>
        </div>
        <div style={{ height: 110, background: "#b3643a", borderTop: "30px solid #c9794a" }} />
      </div>
    ),
    size,
  );
}
