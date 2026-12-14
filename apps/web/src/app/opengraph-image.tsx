import { OG_SIZE, renderOg } from "@/lib/og";

export const alt = "Runecast: read the runes before they move. Bitcoin Runes intelligence from the blocks themselves.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderOg({
    eyebrow: ["Bitcoin Runes", "Intelligence"],
    title: ["Read the runes", "before they move."],
    sub: "Wallets, flows, etchings and smart money, indexed from every block.",
  });
}
