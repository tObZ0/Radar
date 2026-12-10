import type { Metadata } from "next";
import { CopyField } from "@/components/CopyField";
import { LaunchList } from "@/components/LaunchList";
import { TokenStats } from "@/components/TokenStats";
import { PageHeader, Section } from "@/components/ui";
import { QSEAL_MINT, X_HANDLE, X_URL, pumpCoinUrl, solscanTokenUrl } from "@/lib/config";

export const metadata: Metadata = { title: "$QSEAL" };

export default function TokenPage() {
  return (
    <>
      <PageHeader eyebrow="Platform token" title="$QSEAL" intro="The platform token for Qseal. Holder rewards are enabled." />
      <Section className="grid gap-6">
        <div className="spot rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-medium">Contract</h2>
            <span className="inline-flex items-center gap-2 rounded-full border border-ok/40 bg-ok/10 px-3 py-1 text-xs text-ok">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-ok" /> Holder Rewards enabled
            </span>
          </div>
          <div className="mt-4">
            {QSEAL_MINT ? (
              <>
                <CopyField label="$QSEAL contract address" value={QSEAL_MINT} href={solscanTokenUrl(QSEAL_MINT)} />
                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  <a className="text-q hover:underline" href={pumpCoinUrl(QSEAL_MINT)} target="_blank" rel="noreferrer">Pump.fun ↗</a>
                  <a className="text-q hover:underline" href={solscanTokenUrl(QSEAL_MINT)} target="_blank" rel="noreferrer">Solscan ↗</a>
                  <a className="text-q hover:underline" href={X_URL} target="_blank" rel="noreferrer">X @{X_HANDLE} ↗</a>
                </div>
              </>
            ) : (
              <p className="rounded-xl border border-dashed border-line bg-panel-2 p-4 text-sm text-muted">
                The $QSEAL contract address will be published here at launch. Only trust the address shown on this page or posted by{" "}
                <a className="text-q hover:underline" href={X_URL} target="_blank" rel="noreferrer">@{X_HANDLE}</a> on X.
              </p>
            )}
          </div>
        </div>

        <div className="spot rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-medium">Market</h2>
          {QSEAL_MINT ? <TokenStats mint={QSEAL_MINT} /> : <p className="text-sm text-muted">Market data appears once the token is live.</p>}
        </div>

        <div className="spot rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <h2 className="text-lg font-medium">Launched through Qseal</h2>
          <p className="mb-4 mt-1 text-sm text-muted">Coins launched from this browser. A public index of all Qsealed coins is on the roadmap.</p>
          <LaunchList />
        </div>
      </Section>
    </>
  );
}
