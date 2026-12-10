import type { Metadata } from "next";
import { Eyebrow, PageHeader, Section } from "@/components/ui";
import { Reveal } from "@/components/motion/Reveal";
import { QDay } from "@/components/QDay";

export const metadata: Metadata = { title: "About" };

export default function About() {
  return (
    <>
      <PageHeader
        eyebrow="About"
        title="Why hash-based seals"
        intro="Qseal pairs a Solana launchpad with an idea from Bitcoin's post-quantum research: signatures built from nothing but a hash function."
      />
      <Section className="grid gap-10 lg:grid-cols-[1fr_2fr]">
        <Reveal><Eyebrow>The problem</Eyebrow></Reveal>
        <Reveal delay={100} className="space-y-4 text-muted">
          <p>
            Bitcoin, Solana and almost every other chain sign transactions with elliptic-curve cryptography. Its security
            rests on the discrete logarithm problem being hard. Shor&apos;s algorithm, run on a large fault-tolerant
            quantum computer, solves that problem efficiently. No such machine exists today, but coins and keys created now
            may still be around when one does.
          </p>
        </Reveal>

        <Reveal><Eyebrow>Hash-based signatures</Eyebrow></Reveal>
        <Reveal delay={100} className="space-y-4 text-muted">
          <p>
            A hash function is easy to compute forward and infeasible to reverse. Lamport showed in 1979 that this alone is
            enough to build a signature: publish hashes of secret values, then reveal some of the secrets to sign. Winternitz
            improved this by using chains of repeated hashes, so one secret can encode several bits.
          </p>
          <p>
            Quantum computers do not break hash functions the way they break elliptic curves. Grover&apos;s algorithm gives a
            square-root speedup at best, which SHA-256&apos;s 256-bit output absorbs comfortably. That makes hash-based
            schemes the most conservative post-quantum option. NIST has standardised SLH-DSA (SPHINCS+), XMSS and LMS on this basis.
          </p>
        </Reveal>

        <Reveal><Eyebrow>SHRINCS</Eyebrow></Reveal>
        <Reveal delay={100} className="space-y-4 text-muted">
          <p>
            SHRINCS is a hash-based signature design proposed in Bitcoin research. It aims for small signatures in the common
            case by using a stateful, Winternitz-style one-time key path, with a stateless SPHINCS+-style path as a fallback
            when state is lost. The goal is post-quantum signatures compact enough for Bitcoin&apos;s block space.
          </p>
          <p>
            Qseal v1 uses the simplest piece of that picture: a Winternitz one-time signature over SHA-256 (w = 16, 67 chains).
            Each coin gets a fresh key that signs exactly once, so there is no state to track. Qseal does not implement
            SHRINCS itself; it is the inspiration.
          </p>
        </Reveal>

        <Reveal><Eyebrow>What a Qseal proves</Eyebrow></Reveal>
        <Reveal delay={100} className="space-y-4 text-muted">
          <p>
            A Qseal proves that whoever generated the fingerprint recorded in the launch transaction also committed to that
            coin&apos;s exact metadata, creator wallet, mint address and WBTC pair. The proof is checkable with SHA-256 alone.
          </p>
          <p>
            It does not make the coin&apos;s Solana account quantum-resistant. Solana itself still uses Ed25519. It does not
            say anything about the coin&apos;s value or the creator&apos;s intentions. It is a provenance record built to
            outlast the signature schemes in use today.
          </p>
        </Reveal>
      </Section>
      <Section className="mt-20">
        <Reveal><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">See the difference</h2></Reveal>
        <Reveal delay={100} className="mt-6"><QDay /></Reveal>
      </Section>
    </>
  );
}
