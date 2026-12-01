import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { LandingStats } from "./landing-stats";

const FLOW = [
  {
    n: "01",
    title: "Fund the shielded pool",
    body: "Deposit a fixed-size HYPE note from any wallet. The pool records only a Semaphore commitment, never which note is yours.",
  },
  {
    n: "02",
    title: "Authorize from a pseudonym",
    body: "A separate launch identity key, which never holds gas, signs the launch. A zero-knowledge proof spends one note and is bound to those exact parameters.",
  },
  {
    n: "03",
    title: "Relayer deploys",
    body: "An independent relayer submits the transaction and pays the gas. It is reimbursed from the note, so your wallet is not the deployer and pays nothing.",
  },
  {
    n: "04",
    title: "Bond and liquidity locked",
    body: "The contract custodies the bond, 100% of the LP and any dev allocation. Exiting early is possible only by forfeiting the bond to holders.",
  },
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
    <div className="fade-in">
      <section className="pb-16 pt-6 sm:pb-24 sm:pt-12">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line-strong bg-ink-850 px-3 py-1 text-[12px] text-fg-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-violet-400" /> Live contracts · Elysium · chain 99901
        </div>
        <h1 className="max-w-3xl text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] text-fg sm:text-[60px]">
          Launch a token without
          <br className="hidden sm:block" /> <span className="text-violet-300">signing it with your wallet.</span>
        </h1>
        <p className="mt-6 max-w-xl text-[16px] leading-relaxed text-fg-muted sm:text-[17px]">
          Fund through a zero-knowledge shielded pool, deploy through an independent relayer, and lock a bond that is enforced by code. Buyers see every
          commitment. They don&apos;t see your primary wallet.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <ButtonLink href="/create">Create a private launch</ButtonLink>
          <ButtonLink href="/launches" variant="secondary">
            Discover launches
          </ButtonLink>
        </div>
        <LandingStats />
      </section>

      <section className="border-t border-line py-16 sm:py-20">
        <div className="mb-10 max-w-xl">
          <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-violet-400">How it works</div>
          <h2 className="text-[26px] font-semibold tracking-[-0.02em] text-fg sm:text-[30px]">Funding identity and deployment identity are kept apart.</h2>
        </div>
        <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {FLOW.map((f) => (
            <div key={f.n} className="bg-ink-850 p-6">
              <div className="font-mono text-[12px] text-violet-400">{f.n}</div>
              <div className="mt-4 text-[15px] font-semibold text-fg">{f.title}</div>
              <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-10 border-t border-line py-16 sm:py-20 lg:grid-cols-2">
        <div>
          <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-violet-400">Honest privacy</div>
          <h2 className="text-[26px] font-semibold tracking-[-0.02em] text-fg sm:text-[30px]">What a chain observer can and cannot learn.</h2>
          <p className="mt-4 text-[14.5px] leading-relaxed text-fg-muted">
            Privacy here is unlinkability inside an anonymity set, not invisibility. It is only as strong as the number of other deposits in your pool and
            how carefully you time your actions. The relayer is not anonymous infrastructure. It is one hop that removes your wallet from the deployment
            transaction.
          </p>
          <Link href="/docs#threat-model" className="mt-5 inline-block text-[13.5px] font-medium text-violet-300 hover:text-violet-200">
            Read the threat model →
          </Link>
        </div>
        <div className="rounded-2xl border border-line bg-ink-850 p-2 shadow-card">
          {OBSERVER.map(([label, visible]) => (
            <div key={label} className="flex items-center justify-between gap-4 rounded-xl px-4 py-3 text-[13.5px] odd:bg-white/[0.015]">
              <span className="text-fg">{label}</span>
              <span className={visible ? "text-fg-muted" : "text-violet-300"}>{visible ? "Public" : "Not revealed"}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 border-t border-line py-16 sm:grid-cols-3 sm:py-20">
        {[
          ["Audited primitives", "Semaphore v4 Groth16 circuits from its public trusted-setup ceremony, Poseidon and LeanIMT from zk-kit, OpenZeppelin ERC-20 and EIP-712. No custom cryptography."],
          ["Enforceable bond", "The bond, all LP shares and the dev allocation sit in the Launchpad contract. There is no admin key and no path to pull liquidity early without slashing."],
          ["Verifiable launches", "Every launch exposes token, supply, permissions, bond, lock and the launch transaction. The token has no owner, no mint and no transfer tax."],
        ].map(([t, b]) => (
          <div key={t} className="rounded-2xl border border-line bg-ink-850 p-6">
            <div className="text-[15px] font-semibold text-fg">{t}</div>
            <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">{b}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
