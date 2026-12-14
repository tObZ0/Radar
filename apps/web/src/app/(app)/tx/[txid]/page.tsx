import { TxView } from "@/components/views/tx";
export const metadata = { title: "Transaction" };
export default async function Page({ params }: { params: Promise<{ txid: string }> }) {
  return <TxView txid={(await params).txid.toLowerCase()} />;
}
