import type { Metadata } from "next";
import { RecordTool } from "@/components/xlayer/record";

export const metadata: Metadata = { title: "Record a verification" };

export default function Page() {
  return <RecordTool />;
}
