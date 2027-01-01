import type { Metadata } from "next";
import { VerifyTool } from "@/components/lab/verify-tool";

export const metadata: Metadata = { title: "Verify a signature" };

export default function Page() {
  return <VerifyTool />;
}
