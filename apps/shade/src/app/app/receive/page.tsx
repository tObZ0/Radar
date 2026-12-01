"use client";

import { ArrowRight, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { UnlockPanel } from "@/components/identity/identity-gate";
import { Panel, PanelBody } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy";
import { QRCode } from "@/components/ui/qr";
import { Segmented } from "@/components/ui/segmented";
import { useIdentity } from "@/hooks/use-identity";
import { payLink } from "@/lib/links";

export default function ReceivePage() {
  const { session, record } = useIdentity();
  // The meta-address is public: show it from the device record even while keys are locked.
  const uri = session.status === "unlocked" ? session.uri : record?.uri;
  const fingerprint = session.status === "unlocked" ? session.fingerprint : record?.fingerprint;
  const [view, setView] = useState<"link" | "meta">("link");
  const [link, setLink] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    if (uri) setLink(payLink(uri));
    setCanShare(typeof navigator !== "undefined" && !!navigator.share);
  }, [uri]);

  return (
    <>
      <PageHeader eyebrow="Payments" title="Receive" description="One link for every payer. Each payment through it arrives at a brand-new address that only you can open." />
      {!uri ? (
        <UnlockPanel title="Create your pay link" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
          <Panel raised className="overflow-hidden">
            <PanelBody className="grid justify-items-center gap-6 py-10">
              <Segmented value={view} onChange={setView} options={[{ value: "link", label: "Pay link" }, { value: "meta", label: "Meta-address" }]} />
              <div className="rounded-[1.6rem] bg-white/[0.03] p-3 shadow-[inset_0_0_0_1px_rgb(235_235_240/0.08)]">
                <QRCode value={view === "link" ? link || uri : uri} className="size-60 md:size-64" label="Pay link QR code" />
              </div>
              <div className="text-center">
                <div className="eyebrow">Fingerprint</div>
                <div className="mt-2 font-mono text-sm tracking-wider text-silver">{fingerprint}</div>
              </div>
            </PanelBody>
          </Panel>
          <div className="grid content-start gap-5">
            <Panel>
              <PanelBody className="grid gap-5">
                <div>
                  <div className="eyebrow mb-3">{view === "link" ? "Your pay link" : "ERC-5564 stealth meta-address"}</div>
                  <code className="block break-all rounded-xl bg-ink p-4 font-mono text-[12.5px] leading-relaxed text-silver">{view === "link" ? link : uri}</code>
                </div>
                <div className="flex flex-wrap gap-2">
                  <CopyButton value={view === "link" ? link : uri} label={view === "link" ? "Copy link" : "Copy meta-address"} />
                  {canShare && view === "link" && (
                    <Button size="sm" variant="secondary" onClick={() => navigator.share({ title: "Pay me privately with SHADE", url: link }).catch(() => {})}>
                      <Share2 className="size-3.5" /> Share
                    </Button>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-mist">
                  {view === "link"
                    ? "Anyone opening this link can pay you from any wallet. The identity is carried in the link's #fragment, which is never sent to a server."
                    : "Paste this into any ERC-5564 compatible wallet. It works with SHADE, EIDOLON and other scheme-1 apps on Elysium."}
                </p>
              </PanelBody>
            </Panel>
            <Panel>
              <PanelBody className="grid gap-4">
                <div className="eyebrow">Good practice</div>
                <ul className="grid gap-3 text-sm leading-relaxed text-silver">
                  <li>Post the link publicly — it reveals nothing about what you receive.</li>
                  <li>Verify the fingerprint with payers when the channel can be tampered with.</li>
                  <li>Need a fixed amount, memo or deadline? Create a request or invoice instead.</li>
                </ul>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link href="/app/requests">
                    <Button size="sm" variant="outline">
                      New payment request <ArrowRight className="size-3.5" />
                    </Button>
                  </Link>
                  <Link href="/app/collect">
                    <Button size="sm" variant="ghost">
                      Check for payments
                    </Button>
                  </Link>
                </div>
              </PanelBody>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
