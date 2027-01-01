import type { Metadata } from "next";
import { ReadOnlyVerify } from "@/components/xlayer/read-only";

export const metadata: Metadata = { title: "Read-only verification" };

export default function Page() {
  return <ReadOnlyVerify />;
}
