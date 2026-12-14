import { Suspense } from "react";
import { AuthView } from "@/components/views/auth";
export const metadata = { title: "Create account" };
export default function Page() {
  return <Suspense><AuthView mode="register" /></Suspense>;
}
