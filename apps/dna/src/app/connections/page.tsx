import { WalletPicker } from "@/components/dna/wallet-picker";
export const metadata = { title: "Wallet Connections" };
export default function Page() {
  return <WalletPicker title="Wallet Connections" subtitle="Funding sources, direct counterparties and inferred relationships. Observed links are kept separate from inferred ones." sub="/connections" />;
}
