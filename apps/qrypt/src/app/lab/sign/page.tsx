import type { Metadata } from "next";
import { SignTool } from "@/components/lab/sign-tool";

export const metadata: Metadata = { title: "Sign a message" };

export default function Page() {
  return <SignTool />;
}
