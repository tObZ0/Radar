import type { Metadata } from "next";
import { PageHeader, PrimaryLink, Section } from "@/components/ui";
import { VerifyTool } from "@/components/VerifyTool";
import { Reveal } from "@/components/motion/Reveal";

export const metadata: Metadata = { title: "How it works" };

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: "You describe the coin",
    body: "Name, ticker, description and image. The image is hashed with SHA-256 in your browser the moment you select it. The pair is locked to WBTC.",
  },
  {
    title: "A mint address is reserved",
    body: "Your browser generates the new coin's mint keypair before sealing, so the seal can commit to the exact address the coin will have.",
  },
  {
    title: "A one-time hash-based keypair is created",
    body: "From 32 random bytes, the browser derives 67 secret values and hashes each one 15 times. The 67 chain ends form the public key. Hashing all of them together gives the 32-byte fingerprint.",
  },
  {
    title: "The keypair signs a commitment",
    body: "The commitment covers name, ticker, description, image hash, pair, creator wallet, mint address and time. Its SHA-256 digest is split into 64 digits plus a 3-digit checksum. For each digit, the signature reveals that chain's value at that depth. The secret is then wiped: the key is never used again.",
  },
  {
    title: "Launch and record",
    body: "One Solana transaction creates the coin on Pump.fun and includes a Memo instruction with the fingerprint and commitment digest. The fingerprint also goes into the token's metadata description.",
  },
  {
    title: "Anyone can verify",
    body: "Given the certificate, a verifier hashes each revealed value the remaining number of steps to the chain end, rebuilds the public key, and checks that its fingerprint matches the one on-chain. Only SHA-256 is involved.",
  },
];

export default function HowItWorks() {
  return (
    <>
      <PageHeader
        eyebrow="How it works"
        title="From form to on-chain seal"
        intro="Everything cryptographic happens in your browser. The server only relays public data to IPFS and the launch builder."
      />
      <Section>
        <ol className="grid gap-4">
          {STEPS.map((s, i) => (
            <Reveal as="li" key={s.title} delay={i * 60} className="spot grid gap-4 rounded-2xl border border-line bg-panel p-5 sm:grid-cols-[64px_1fr] sm:p-6">
              <span className="font-mono text-2xl text-btc">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h2 className="text-lg font-medium">{s.title}</h2>
                <p className="mt-2 text-muted">{s.body}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </Section>

      <Section className="mt-12 grid gap-6 lg:grid-cols-2">
        <div className="spot rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <h2 className="text-lg font-medium">What is recorded on-chain</h2>
          <pre className="mt-4 overflow-x-auto rounded-xl border border-line bg-panel-2 p-4 font-mono text-xs leading-relaxed text-muted">
{`Memo program: MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr

qseal:v1
  :fp=<64-hex public-key fingerprint>
  :digest=<64-hex commitment digest>
  :pair=WBTC`}
          </pre>
          <p className="mt-4 text-sm text-muted">
            The memo sits in the same transaction that creates the coin, signed by the creator&apos;s wallet. The full
            certificate (public key seed, signature and commitment) is about 2.2 KB and is downloaded after launch.
          </p>
        </div>
        <VerifyTool />
      </Section>

      <Section className="mt-12">
        <PrimaryLink href="/launch">Launch a coin</PrimaryLink>
      </Section>
    </>
  );
}
