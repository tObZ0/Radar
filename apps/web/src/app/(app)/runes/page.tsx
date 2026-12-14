import { Suspense } from "react";
import { ExplorerView } from "@/components/views/explorer";
export const metadata = { title: "Rune Explorer" };
export default function Page() {
  return <Suspense><ExplorerView /></Suspense>;
}
