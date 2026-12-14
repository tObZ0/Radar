import { Suspense } from "react";
import { AuthView } from "@/components/views/auth";
export const metadata = { title: "Sign in" };
export default function Page() {
  return <Suspense><AuthView mode="login" /></Suspense>;
}
