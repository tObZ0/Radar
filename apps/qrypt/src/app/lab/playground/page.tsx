import type { Metadata } from "next";
import { Playground } from "@/components/lab/playground";

export const metadata: Metadata = { title: "Playground" };

export default function Page() {
  return <Playground />;
}
