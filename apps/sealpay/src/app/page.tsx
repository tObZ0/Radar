import Link from "next/link";
import { Footer, Nav } from "@/components/site";
import { HeroEnvelope } from "@/components/hero-envelope";
import { PacketTeaser } from "@/components/packet-teaser";
import { WaxSeal } from "@/components/seal";

const STEPS = [
  { n: "I", t: "Write it", d: "Who it's for, how much, and a note. SOL or USDC, from a few cents up." },
  { n: "II", t: "Seal it", d: "Your wallet moves the money into a one-time envelope on Solana. Its key exists only inside the link you're given." },
  { n: "III", t: "Send it", d: "Email it, WhatsApp it, text it. They tap the seal, it breaks, and the money moves to their wallet in seconds." },
];

const WHY = [
  { t: "Nothing to sign up for", d: "Your friend doesn't need an account, an app, or SOL for fees. The envelope pays its own way." },
  { t: "We never hold your money", d: "It sits on-chain in the envelope itself. Sealpay has no servers holding funds and never sees a key." },
  { t: "Take it back any time", d: "Until it's opened, the envelope is yours. One tap returns it to your wallet." },
  { t: "Proof on every envelope", d: "Sealing and opening are Solana transactions anyone can check on an explorer." },
];

export default function Home() {
  return (
    <main className="relative">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-[900px]" />
      <Nav />

      <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-16 pt-10 lg:grid-cols-[1fr_1.1fr] lg:pt-16">
        <div className="rise">
          <div className="eyebrow">Money, by letter</div>
          <h1 className="mt-5 font-serif text-[clamp(48px,8vw,96px)] leading-[0.95] tracking-tight">
            Send money<br />like a <em className="text-wax-hi">letter.</em>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">
            Seal SOL or USDC in an envelope and send the link to anyone, by email or any chat. They break the seal and it&apos;s theirs. No account. No app. Nothing held by us.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link href="/send" className="rounded-full bg-wax px-7 py-3.5 font-medium text-ink shadow-[0_10px_30px_rgba(161,42,42,.35)] hover:bg-wax-hi">Seal an envelope</Link>
            <Link href="#how" className="px-2 py-3 text-muted hover:text-ink">How it works →</Link>
          </div>
          <div className="mt-10 font-mono text-[11px] uppercase tracking-[.18em] text-faint">Works with Phantom · Solflare · Backpack</div>
        </div>
        <HeroEnvelope />
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
        <div className="eyebrow">How it works</div>
        <h2 className="mt-4 max-w-2xl font-serif text-5xl leading-[1.05]">Three steps, the oldest way there is.</h2>
        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="bg-night p-8">
              <div className="font-serif text-5xl italic text-brass">{s.n}</div>
              <div className="mt-6 text-xl font-medium">{s.t}</div>
              <p className="mt-3 leading-relaxed text-muted">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="packets" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
        <div className="grid items-center gap-14 overflow-hidden rounded-3xl border border-wax/30 bg-[radial-gradient(ellipse_at_top_right,rgba(161,42,42,.22),transparent_60%)] p-8 md:p-14 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <div className="eyebrow text-brass">New · Red packets</div>
            <h2 className="mt-4 font-serif text-5xl leading-[1.05]">One link.<br />The whole group chat<br /><span className="italic text-wax-hi">fighting over it.</span></h2>
            <p className="mt-6 max-w-md leading-relaxed text-muted">Seal 50 USDC for the first 10 people. Drop the link anywhere. Everyone taps the gold seal, grabs a random share, and watches who got the most. Every amount is fixed on-chain the moment you seal it.</p>
            <ul className="mt-6 space-y-2 text-sm text-muted">
              <li><span className="text-brass">◆</span> 2 to 20 people · lucky draw or equal split</li>
              <li><span className="text-brass">◆</span> One share per wallet, no SOL needed to grab</li>
              <li><span className="text-brass">◆</span> Whatever nobody grabs, you take back</li>
            </ul>
            <Link href="/send" className="mt-8 inline-block rounded-full bg-wax px-7 py-3.5 font-medium text-ink hover:bg-wax-hi">Drop a red packet</Link>
          </div>
          <PacketTeaser />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <div className="eyebrow">Why it&apos;s different</div>
            <h2 className="mt-4 font-serif text-5xl leading-[1.05]">The envelope <em>is</em> the account.</h2>
            <p className="mt-6 max-w-sm text-muted">Every envelope is its own tiny wallet. That&apos;s why anyone can receive, and why there&apos;s nothing for anyone to hack on our side.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {WHY.map((w) => (
              <div key={w.t} className="rounded-2xl border border-line bg-night-2 p-6">
                <WaxSeal size={34} />
                <div className="mt-5 text-lg font-medium">{w.t}</div>
                <p className="mt-2 text-sm leading-relaxed text-muted">{w.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="safety" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
        <div className="rounded-3xl border border-line bg-night-2 p-8 md:p-14">
          <div className="eyebrow">Safety</div>
          <h2 className="mt-4 max-w-2xl font-serif text-5xl leading-[1.05]">Treat the link like cash in an envelope.</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            <p className="text-muted"><span className="text-ink">Whoever has the link can open it.</span> Send it only to the person it&apos;s for, and only once.</p>
            <p className="text-muted"><span className="text-ink">The key never leaves the link.</span> It lives after the # in the address, which browsers never send to any server, including ours.</p>
            <p className="text-muted"><span className="text-ink">Sent the wrong way?</span> Open <Link href="/sent" className="text-brass hover:underline">Sent</Link> on the device you sealed it from and take it back before it&apos;s opened.</p>
          </div>
          <p className="mt-10 text-sm text-faint">Sealpay will never ask for your seed phrase or private key. Nobody legitimate will.</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20 text-center">
        <h2 className="font-serif text-[clamp(40px,6vw,72px)] leading-none">Someone deserves a letter.</h2>
        <Link href="/send" className="mt-10 inline-block rounded-full bg-wax px-8 py-4 font-medium text-ink hover:bg-wax-hi">Seal an envelope</Link>
      </section>
      <Footer />
    </main>
  );
}
