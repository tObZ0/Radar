import { Suspense } from "react";
import { AlertsView } from "@/components/views/alerts";
export const metadata = { title: "Alerts" };
export default function Page() {
  return <Suspense><AlertsView /></Suspense>;
}
