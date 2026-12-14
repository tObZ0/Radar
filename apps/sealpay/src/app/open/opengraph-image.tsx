import { OG_SIZE, shareCard } from "@/lib/og";
export const alt = "You've got a sealed envelope";
export const size = OG_SIZE;
export const contentType = "image/png";
// Generic on purpose: the envelope's details live after the # and never reach the server.
export default function Image() {
  return shareCard({ eyebrow: "A sealed envelope", title: "You've got", accent: "an envelope.", sub: "Tap the wax seal to open it" });
}
