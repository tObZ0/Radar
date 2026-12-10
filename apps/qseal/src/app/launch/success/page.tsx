import type { Metadata } from "next";
import { Suspense } from "react";
import { LaunchSuccess } from "@/components/LaunchSuccess";
import { Section } from "@/components/ui";

export const metadata: Metadata = { title: "Launched" };

export default function SuccessPage() {
  return (
    <Section className="pt-14 sm:pt-20">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <LaunchSuccess />
      </Suspense>
    </Section>
  );
}
