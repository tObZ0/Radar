import Link from "next/link";
import { Icon } from "@/components/icons";
import { Avatar, HostAvatar, PixelSprite } from "@/components/sprite";
import { PONS_URL } from "@/lib/config";
import { TEMPLATES } from "@/lib/sprites";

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

/** The lower part of the home page. The header links here with #how-it-works. */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-[75px] pt-20 sm:pt-28">
      <p className="text-[15px] font-semibold text-violetink">How it works</p>
      <h2 id="how-title" className="mt-2 text-[clamp(34px,4.4vw,52px)] font-bold leading-[1.06] tracking-[-0.04em]">From one sentence to a token that talks</h2>
      <p className="mt-4 max-w-2xl text-lg leading-8 text-body">Sprylo is an AI host that designs tokens with a personality. Here is what happens between your idea and a live token page.</p>
      <ol className="mt-10 grid gap-4.5 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="card overflow-hidden">
            <div className="grid h-40 place-items-center" style={{ background: s.sprite.bg }}><PixelSprite sprite={s.sprite} className="size-28" /></div>
            <div className="p-5"><h3 className="flex items-center gap-2.5 text-lg font-semibold"><span aria-hidden className="grid size-7 place-items-center rounded-lg bg-ink font-pixel text-base text-lime">{i + 1}</span>{s.title}</h3><p className="mt-2.5 text-[15px] leading-6 text-body">{s.text}</p></div>
          </li>
        ))}
      </ol>
      <div className="card mt-14 flex flex-col gap-6 p-6 sm:flex-row sm:p-8">
        <HostAvatar className="size-24 rounded-3xl" />
        <div className="max-w-2xl">
          <h3 className="text-2xl font-semibold tracking-tight">What is an AI agent token?</h3>
          <p className="mt-3 leading-7 text-body">On Sprylo, it is an ordinary token with a character attached. The token lives on Robinhood Chain. The character lives on its Sprylo page, where an AI model plays it using the story and personality the creator approved.</p>
          <p className="mt-3 leading-7 text-body">The agent is there for conversation. It has no wallet, no control over the token and no link to its price.</p>
          <Link href="/explore" className="mt-4 inline-flex items-center gap-2 font-semibold hover:underline">Meet the agents <Icon name="arrow" size={17} /></Link>
        </div>
        <div aria-hidden className="ml-auto hidden shrink-0 grid-cols-2 gap-3.5 self-center lg:grid">
          {[TEMPLATES.moon, TEMPLATES.ghost, TEMPLATES.cat, TEMPLATES.robot].map((sprite, i) => <Avatar key={i} sprite={sprite} className="size-28 rounded-3xl" />)}
        </div>
      </div>
      <div className="mt-20 grid gap-6 sm:mt-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12">
        <h3 className="text-[28px] font-semibold tracking-tight">Common questions</h3>
        <div className="card divide-y divide-line px-5">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-4"><summary className="flex list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">{q}<Icon name="arrow" size={17} className="rotate-90 transition group-open:-rotate-90" /></summary><p className="mt-2.5 max-w-3xl text-[15px] leading-6 text-body">{a}</p></details>
          ))}
        </div>
      </div>
      <div className="mt-20 rounded-[32px] bg-ink px-6 py-14 text-center text-white sm:mt-28 sm:py-20">
        <h3 className="text-[clamp(30px,4vw,46px)] font-bold leading-[1.08] tracking-[-0.04em]">Got an idea? Sprylo is listening.</h3>
        <div className="mt-7 flex flex-wrap justify-center gap-3"><Link href="/create" className="btn btn-lime px-6 py-3.5">Start with Sprylo <Icon name="arrow" size={18} /></Link><a href={PONS_URL} target="_blank" rel="noopener noreferrer" className="btn btn-light px-6 py-3.5">Visit Pons <Icon name="out" size={17} /></a></div>
      </div>
    </section>
  );
}
