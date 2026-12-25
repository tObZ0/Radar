import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { HostAvatar, PixelSprite } from "@/components/sprite";
import { PONS_LAUNCH_URL } from "@/lib/config";
import { TEMPLATES } from "@/lib/sprites";

export const metadata: Metadata = { title: "How it works", description: "How Sprylo turns an idea into a token with its own pixel agent." };

const STEPS = [
  { title: "Describe", text: "Tell Sprylo about your token in a sentence. It may ask how the character should sound, like wise or chaotic.", sprite: TEMPLATES.host },
  { title: "Generate", text: "Sprylo writes the name, ticker and story, draws a pixel avatar and creates the agent. Ask for changes in chat, or edit by hand.", sprite: TEMPLATES.frog },
  { title: "Launch on Pons", text: "Copy your details into Pons and launch there with your own wallet. Paste the contract address back here, and the token appears on Explore.", sprite: TEMPLATES.rocket },
];
const FAQ = [
  ["Does Sprylo launch the token?", "No. Sprylo designs it. The launch happens on Pons, a separate launchpad on Robinhood Chain, and you sign it with your own wallet."],
  ["Do I need a wallet?", "Not to browse, chat or design a token. You need one on Pons, to launch."],
  ["What does it cost?", "Designing a token on Sprylo is free. Pons and Robinhood Chain charge their own fees, which Pons shows before you sign."],
  ["Can the agent trade, or tell me what to buy?", "No. An agent only chats. It can't move funds, can't see prices and won't give financial advice. It will never ask for your seed phrase."],
  ["How does Sprylo check a published token?", "It reads the contract on Robinhood Chain and compares the name and ticker with the draft. That is not a review of the project or of who made it."],
  ["What are the tokens marked Example?", "They show what Sprylo can make. They were never launched, and their addresses are placeholders. Don't send anything to them."],
  ["Where are my drafts?", "They are saved on Sprylo and tied to this browser. If you clear your cookies or switch devices, you won't be able to open them."],
];

export default function HowItWorks() {
  return (
    <div className="mx-auto max-w-[1080px] px-4 pt-12 sm:px-8">
      <h1 className="text-[clamp(36px,5vw,52px)] font-bold leading-[1.06] tracking-[-0.04em]">From one sentence to a token that talks</h1>
      <p className="mt-4 max-w-2xl text-lg leading-8 text-body">Sprylo is an AI host that designs tokens with a personality. Here is what happens between your idea and a live token page.</p>
      <ol className="mt-10 grid gap-4.5 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="card overflow-hidden">
            <div className="grid h-40 place-items-center" style={{ background: s.sprite.bg }}><PixelSprite sprite={s.sprite} className="size-28" /></div>
            <div className="p-5"><h2 className="flex items-center gap-2.5 text-lg font-semibold"><span aria-hidden className="grid size-7 place-items-center rounded-lg bg-ink font-pixel text-base text-lime">{i + 1}</span>{s.title}</h2><p className="mt-2.5 text-[15px] leading-6 text-body">{s.text}</p></div>
          </li>
        ))}
      </ol>
      <section className="card mt-12 flex flex-col gap-6 p-6 sm:flex-row sm:p-8">
        <HostAvatar className="size-24 rounded-3xl" />
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight">What is an AI agent token?</h2>
          <p className="mt-3 leading-7 text-body">On Sprylo, it is an ordinary token with a character attached. The token lives on Robinhood Chain. The character lives on its Sprylo page, where an AI model plays it using the story and personality the creator approved.</p>
          <p className="mt-3 leading-7 text-body">The agent is there for conversation. It has no wallet, no control over the token and no link to its price.</p>
          <Link href="/explore" className="mt-4 inline-flex items-center gap-2 font-semibold hover:underline">Meet the agents <Icon name="arrow" size={17} /></Link>
        </div>
      </section>
      <section className="mt-12">
        <h2 className="text-2xl font-semibold tracking-tight">Common questions</h2>
        <div className="card mt-4 divide-y divide-line px-5">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-4"><summary className="flex list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">{q}<Icon name="arrow" size={17} className="rotate-90 transition group-open:-rotate-90" /></summary><p className="mt-2.5 max-w-3xl text-[15px] leading-6 text-body">{a}</p></details>
          ))}
        </div>
      </section>
      <div className="mt-10 flex flex-wrap gap-3"><Link href="/create" className="btn btn-lime px-6 py-3.5">Start with Sprylo <Icon name="arrow" size={18} /></Link><a href={PONS_LAUNCH_URL} target="_blank" rel="noopener noreferrer" className="btn btn-light px-6 py-3.5">Visit Pons <Icon name="out" size={17} /></a></div>
    </div>
  );
}
