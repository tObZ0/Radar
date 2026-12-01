"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { metaAddressFingerprint, parsePaymentInput } from "@shade/stealth";
import { PublicShell } from "@/components/public-shell";
import { SendForm } from "@/components/send/send-form";
import { EmptyState } from "@/components/ui/states";
import { LogoMark } from "@/components/brand/logo";
import type { ResolvedRecipient } from "@/lib/send/recipient";
import { RequestPayment } from "@/components/merchant/request-payment";

type Parsed = { kind: "identity"; recipient: ResolvedRecipient } | { kind: "request"; encoded: string } | { kind: "error"; message: string };

function parseHash(hash: string): Parsed {
  try {
    const input = parsePaymentInput(`#${hash.replace(/^#/, "")}`);
    if (input.kind === "meta") return { kind: "identity", recipient: { meta: input.meta, fingerprint: metaAddressFingerprint(input.meta), source: "link" } };
    if (input.kind === "request") return { kind: "request", encoded: input.encoded };
    return { kind: "error", message: "This link does not contain a SHADE payment." };
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

export default function PayPage() {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  useEffect(() => {
    const update = () => setParsed(window.location.hash.length > 1 ? parseHash(window.location.hash) : { kind: "error", message: "This pay link is empty." });
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  return (
    <PublicShell>
      {!parsed ? null : parsed.kind === "error" ? (
        <EmptyState icon={<LogoMark className="size-6" />} title="This link can't be used">
          {parsed.message}
        </EmptyState>
      ) : parsed.kind === "request" ? (
        <RequestPayment encoded={parsed.encoded} />
      ) : (
        <>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="mb-10 max-w-2xl">
            <div className="eyebrow mb-4">Private payment</div>
            <h1 className="font-display text-5xl leading-[1.02] md:text-6xl">
              Pay <span className="text-metal">{parsed.recipient.fingerprint}</span>
            </h1>
            <p className="mt-4 text-silver">Your payment goes to a fresh address that only this recipient can open. If you were given the fingerprint separately, check it matches.</p>
          </motion.div>
          <SendForm preset={{ recipient: parsed.recipient, source: "link" }} />
        </>
      )}
    </PublicShell>
  );
}
