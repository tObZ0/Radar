import type { Metadata } from "next";
import { LaunchForm } from "@/components/LaunchForm";
import { PageHeader, Section } from "@/components/ui";

export const metadata: Metadata = { title: "Launch" };

export default function LaunchPage() {
  return (
    <>
      <PageHeader
        eyebrow="Launch"
        title="Launch a Qsealed coin"
        intro="Fill in the details, generate the seal in your browser, then launch on Pump.fun. The seal fingerprint is written on-chain with the coin."
      />
      <Section>
        <LaunchForm />
      </Section>
    </>
  );
}
