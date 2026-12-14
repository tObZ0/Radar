import { OG_SIZE, renderOg } from "@/lib/og";

export const alt = "Runecast features: eight instruments for Bitcoin Runes, from the explorer to the grounded AI analyst.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderOg({
    eyebrow: ["Features", "Eight instruments"],
    title: ["Every rune,", "every wallet."],
    sub: "Explorer, wallet labels, smart money, etchings, flow, a grounded AI analyst, alerts and watchlists.",
  });
}
