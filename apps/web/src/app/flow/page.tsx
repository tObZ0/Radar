import { Suspense } from "react";
import { FlowView } from "@/components/views/flow";
export const metadata = { title: "Rune Flow" };
export default function Page() {
  return <Suspense><FlowView /></Suspense>;
}
