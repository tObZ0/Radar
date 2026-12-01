"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { SendForm } from "@/components/send/send-form";

export default function SendPage() {
  // Allow deep links like /app/send#to=st:elysium:0x… to prefill the recipient.
  const [initial, setInitial] = useState<string | null>(null);
  useEffect(() => setInitial(window.location.hash.length > 1 ? window.location.href : ""), []);
  return (
    <>
      <PageHeader eyebrow="Payments" title="Send privately" description="Pay a SHADE link, any ERC-5564 stealth meta-address, or a wallet that published its keys. The recipient's identity never appears on-chain." />
      {initial !== null && <SendForm initialRecipient={initial} />}
    </>
  );
}
