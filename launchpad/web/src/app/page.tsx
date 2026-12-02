import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { FlowDiagram, Reveal, Starfield } from "@/components/motion";
import { LandingStats } from "./landing-stats";

const FLOW = [
  { n: "01", title: "Fund the shielded pool", body: "Deposit a fixed-size HYPE note from any wallet. The pool stores only a Semaphore commitment, never which note is yours." },
  { n: "02", title: "Authorize from a pseudonym", body: "A launch identity key that never holds gas signs the launch. A zero-knowledge proof spends one note and is bound to those exact parameters." },
  { n: "03", title: "Relayer deploys", body: "An independent relayer submits the transaction and pays the gas, reimbursed from the note. Your wallet is not the deployer and pays nothing." },
  { n: "04", title: "Bond and liquidity locked", body: "The contract holds the bond, 100% of the LP and any dev allocation. The only way out early is to forfeit the bond to holders." },
];

const OBSERVER = [
  ["Token, supply, pool reserves, permissions", true],
  ["Bond amount, lock duration, unlock time, status", true],
  ["That a valid note from the pool funded the launch", true],
  ["The launch identity (a pseudonym) and payout address", true],
  ["Which deposit funded the launch", false],
  ["The primary wallet behind the launch", false],
] as const;

export default function Landing() {
  return (
    <div>
      {/* ---------- hero: full-bleed night sky ---------- */}
      <section className="fullbleed relative -mt-10 overflow-hidden border-b border-line sm:-mt-14">
        <Starfield />
        <div aria-hidden className="pointer-events-none absolute -left-40 top-10 h-[420px] w-[620px] rounded-full bg-violet-600/[0.13] blur-[110px] animate-drift" />
        <div aria-hidden className="pointer-events-none absolute -right-32 top-40 h-[360px] w-[520px] rounded-full bg-dusk/[0.06] blur-[120px] animate-drift-slow" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-ink-950" />
        {/* large faint star, slowly rotating */}
        <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute right-[6%] top-24 hidden h-64 w-64 animate-orbit lg:block">
          <defs><linearGradient id="hs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#A496FF" stopOpacity=".22" /><stop offset="1" stopColor="#A496FF" stopOpacity=".02" /></linearGradient></defs>
          <path d="M12 0c1 9 3 11 12 12-9 1-11 3-12 12-1-9-3-11-12-12 9-1 11-3 12-12z" fill="url(#hs)" stroke="#C4BBFF" strokeOpacity=".18" strokeWidth=".08" />
        </svg>

        <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-20 sm:px-6 sm:pb-28 sm:pt-28">
          <div className="animate-rise mb-7 inline-flex items-center gap-2 rounded-full border border-violet-500/25 bg-violet-500/[0.07] px-3 py-1 text-[12px] text-violet-200 backdrop-blur">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet-400 opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-violet-400" />
            </span>
            Private launches on Elysium · chain 99901
          </div>
          <h1 className="max-w-4xl text-[42px] font-semibold leading-[1.02] tracking-[-0.035em] text-fg sm:text-[68px]">
            <span className="animate-rise block [animation-delay:80ms]">Launch a token without</span>
            <span className="text-moonlight animate-shimmer block [animation-delay:160ms]">signing it with your wallet.</span>
          </h1>
          <p className="animate-rise mt-7 max-w-xl text-[16px] leading-relaxed text-fg-muted [animation-delay:260ms] sm:text-[17.5px]">
            Fund through a zero-knowledge shielded pool, deploy through an independent relayer, and lock a bond that the code enforces. Buyers see every
            commitment. They never see your primary wallet.
          </p>
          <div className="animate-rise mt-10 flex flex-wrap gap-3 [animation-delay:360ms]">
            <ButtonLink href="/create" className="group">
              Create a private launch
              <span className="transition-transform duration-300 group-hover:translate-x-0.5">→</span>
            </ButtonLink>
            <ButtonLink href="/launches" variant="secondary" className="backdrop-blur">
              Discover launches
            </ButtonLink>
          </div>
          <div className="animate-rise [animation-delay:460ms]">
            <LandingStats />
          </div>
        </div>
      </section>

      {/* ---------- flow ---------- */}
      <section className="py-20 sm:py-28">
        <Reveal className="mb-10 max-w-2xl">
          <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-400">How it works</div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-fg sm:text-[38px]">
            Your money moves. <span className="text-fg-faint">Your identity doesn&apos;t.</span>
          </h2>
        </Reveal>
        <Reveal delay={100}>
          <FlowDiagram />
        </Reveal>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FLOW.map((f, i) => (
            <Reveal key={f.n} delay={i * 90}>
              <div className="spot group h-full rounded-2xl border border-line bg-ink-850 p-6 transition-all duration-300 ease-soft hover:-translate-y-0.5 hover:border-violet-500/25">
                <div className="font-mono text-[12px] text-violet-400">{f.n}</div>
                <div className="mt-4 text-[15px] font-semibold text-fg">{f.title}</div>
                <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">{f.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------- observer ---------- */}
      <section className="grid gap-10 border-t border-line py-20 sm:py-28 lg:grid-cols-2">
        <Reveal>
          <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-400">Honest privacy</div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-fg sm:text-[38px]">What a chain observer can and cannot learn.</h2>
          <p className="mt-5 text-[15px] leading-relaxed text-fg-muted">
            Privacy here means your launch can&apos;t be linked to your deposit among everyone else&apos;s. It does not make you invisible. It&apos;s only as strong as the number of deposits in your pool and how
            patiently you time your launch. The relayer isn&apos;t magic either: it&apos;s one hop that takes your wallet out of the deployment.
          </p>
          <Link href="/docs#threat-model" className="group mt-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-violet-300 hover:text-violet-200">
            Read the threat model <span className="transition-transform duration-300 group-hover:translate-x-0.5">→</span>
          </Link>
        </Reveal>
        <Reveal delay={120}>
          <div className="rounded-2xl border border-line bg-ink-850 p-2 shadow-card">
            {OBSERVER.map(([label, visible], i) => (
              <div
                key={label}
                className={`flex items-center justify-between gap-4 rounded-xl px-4 py-3.5 text-[13.5px] transition-colors duration-300 ${visible ? "hover:bg-white/[0.02]" : "bg-violet-500/[0.06] hover:bg-violet-500/[0.1]"}`}
                style={{ transitionDelay: `${i * 30}ms` }}
              >
                <span className="text-fg">{label}</span>
                {visible ? (
                  <span className="text-fg-faint">Public</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-violet-300">
                    <svg viewBox="0 0 24 24" className="h-3 w-3 animate-twinkle"><path d="M12 2c.8 6 1.9 7.2 8 8-6.1.8-7.2 2-8 8-.8-6-1.9-7.2-8-8 6.1-.8 7.2-2 8-8z" fill="currentColor" transform="translate(0 2)" /></svg>
                    Hidden
                  </span>
                )}
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ---------- pillars ---------- */}
      <section className="grid gap-4 border-t border-line py-20 sm:grid-cols-3 sm:py-24">
        {[
          ["No new cryptography", "Semaphore v4 circuits from its public trusted-setup ceremony, Poseidon and LeanIMT from zk-kit, OpenZeppelin ERC-20 and EIP-712. Nothing invented here.", "violet"],
          ["A bond the code enforces", "The bond, every LP share and the dev allocation sit inside the Launchpad contract. No admin key. No way to pull liquidity early without being slashed.", "dusk"],
          ["Verifiable launches", "Each launch publishes its token, supply, permissions, bond, lock and launch transaction. No owner, no mint, no transfer tax.", "violet"],
        ].map(([t, b, tone], i) => (
          <Reveal key={t} delay={i * 110}>
            <div className="spot h-full rounded-2xl border border-line bg-ink-850 p-7 transition-all duration-300 hover:-translate-y-0.5 hover:border-white/15">
              <div className={`mb-5 h-px w-10 ${tone === "dusk" ? "bg-dusk/70" : "bg-violet-400/70"}`} />
              <div className="text-[16px] font-semibold text-fg">{t}</div>
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-fg-muted">{b}</p>
            </div>
          </Reveal>
        ))}
      </section>

      {/* ---------- closing CTA ---------- */}
      <Reveal>
        <section className="relative mb-6 overflow-hidden rounded-3xl border border-violet-500/20 bg-ink-900 px-6 py-16 text-center sm:py-20">
          <Starfield density={0.0003} />
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-64 w-[640px] -translate-x-1/2 rounded-full bg-violet-600/20 blur-[100px]" />
          <div className="relative">
            <h2 className="mx-auto max-w-xl text-[28px] font-semibold leading-tight tracking-[-0.025em] text-fg sm:text-[36px]">Launch after dark.</h2>
            <p className="mx-auto mt-4 max-w-md text-[15px] text-fg-muted">Fund a note today. Let the pool grow. Launch when the set is large enough to hide in.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/fund">Fund a note</ButtonLink>
              <ButtonLink href="/docs" variant="secondary">Read the docs</ButtonLink>
              <a href="https://x.com/launch_nocturne" target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg px-5 text-sm font-medium text-fg-muted transition-colors hover:bg-white/[0.04] hover:text-fg">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg> Follow on X
              </a>
            </div>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
