import type { Metadata } from "next";
import { KeyGenerator } from "@/components/lab/key-generator";

export const metadata: Metadata = { title: "Generate keys" };

export default function Page() {
  return <KeyGenerator />;
}
