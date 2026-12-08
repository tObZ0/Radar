import { WalletPicker } from "@/components/dna/wallet-picker";
export const metadata = { title: "Trading Intelligence" };
export default function Page() {
  return <WalletPicker title="Trading Intelligence" subtitle="Reconstructed trades with filters by token, side, outcome and date range; volume, realised PnL and per-token results." sub="/trading" />;
}
