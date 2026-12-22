import type { Metadata } from "next";
import { Forge } from "@/components/radar/runes/forge";

export const metadata: Metadata = { title: "Rune Forge", description: "Design a Bitcoin rune, inspect its runestone, and race bots to mint it." };

export default function Page() {
  return <Forge />;
}
