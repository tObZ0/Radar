import type { Metadata } from "next";
import { HistoryView } from "@/components/lab/history";

export const metadata: Metadata = { title: "Activity history" };

export default function Page() {
  return <HistoryView />;
}
