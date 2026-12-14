import { OG_SIZE, shareCard } from "@/lib/og";
export const alt = "Sealpay: send money like a letter";
export const size = OG_SIZE;
export const contentType = "image/png";
export default function Image() {
  return shareCard({ eyebrow: "Money, by letter", title: "Send money", accent: "like a letter.", sub: "SOL & USDC · No account to receive" });
}
