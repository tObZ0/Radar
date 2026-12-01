import { ProtocolPanel } from "@/components/protocol-panel";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-10 px-6 py-24">
      <div>
        <p className="font-mono text-xs tracking-[0.3em] text-mist">SHADE · BUILD PREVIEW</p>
        <h1 className="mt-4 font-display text-6xl leading-none">
          Private payments, <em className="text-silver">on Elysium.</em>
        </h1>
        <p className="mt-6 max-w-lg text-silver">
          Protocol verification runs live against the configured RPC. The full interface arrives in the next milestone.
        </p>
      </div>
      <ProtocolPanel />
    </main>
  );
}
