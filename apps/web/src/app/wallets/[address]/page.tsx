import { WalletView } from "@/components/views/wallet";
export const metadata = { title: "Wallet" };
export default async function Page({ params }: { params: Promise<{ address: string }> }) {
  return <WalletView address={decodeURIComponent((await params).address)} />;
}
