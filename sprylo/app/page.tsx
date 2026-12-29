import Link from "next/link";
import { PixelTag } from "@/components/bits";
import { HeroChat } from "@/components/hero-chat";
import { HowItWorks } from "@/components/how-it-works";
import { Icon } from "@/components/icons";
import { PixelSprite } from "@/components/sprite";
import { SmallCard } from "@/components/token-card";
import { aiEnabled } from "@/lib/server/ai";
import { listTokens } from "@/lib/server/repo";
import { TEMPLATES } from "@/lib/sprites";

export const dynamic = "force-dynamic";

const STEPS = [
  ["Describe", "Tell the host your token idea in one sentence."],
  ["Generate", "Get a name, story, pixel avatar and agent."],
  ["Launch on Pons", "Publish the token and share its page."],
];

export default async function Home() {
  const { tokens } = await listTokens({ limit: 4 });
  const live = tokens.some((t) => !t.isExample);
  return (
    <div className="relative overflow-x-clip">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[760px] bg-[radial-gradient(420px_360px_at_0%_48%,#e3dfff_0%,transparent_100%),radial-gradient(520px_420px_at_98%_12%,#e2f6b8_0%,transparent_100%)]" />
      <div className="relative mx-auto max-w-[1392px] px-4 sm:px-8">
        <section className="grid items-center gap-12 pb-14 pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,600px)] lg:gap-16 lg:pt-16">
          <div>
            <p className="inline-flex items-center gap-2.5 rounded-full border border-line bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] leading-4 text-body sm:text-sm"><PixelTag className="rounded-full! px-2.5 text-sm">AI agent</PixelTag> <span>Launchpad for tokens with a personality</span></p>
            <h1 className="mt-6 text-[clamp(42px,6vw,68px)] font-bold leading-[1.03] tracking-[-0.045em]">
              Launch a token.<br />Meet its <span className="whitespace-nowrap bg-[linear-gradient(var(--color-lime),var(--color-lime))] bg-[length:100%_0.2em] bg-[position:0_96%] bg-no-repeat">pixel agent.</span>
            </h1>
            <p className="mt-5 max-w-[570px] text-lg leading-[1.6] text-body sm:text-[19px]">
              Describe your idea to Sprylo, the AI host. It writes the name, ticker and story, creates a pixel-art avatar, and gives your token its own AI character that anyone can chat with. Then launch it on Pons.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/create" className="btn btn-lime px-6 py-3.5 text-[17px]">Start with Sprylo <Icon name="arrow" size={19} /></Link>
              <Link href="/explore" className="btn btn-light px-6 py-3.5 text-[17px]">Explore launches</Link>
            </div>
            <ol className="mt-11 grid gap-6 sm:grid-cols-3">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="flex gap-3">
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-ink font-pixel text-lg text-lime">{i + 1}</span>
                  <div><h2 className="text-[15px] font-semibold">{title}</h2><p className="mt-1 text-[13.5px] leading-[21px] text-muted">{text}</p></div>
                </li>
              ))}
            </ol>
          </div>
          <div className="relative min-w-0">
            <HeroChat demo={!aiEnabled()} />
            <span aria-hidden className="absolute -right-5 -top-6 hidden items-center gap-2.5 rounded-2xl border border-line bg-white py-2.5 pl-3 pr-3 text-[13px] font-semibold shadow-float motion-safe:animate-bob xl:flex"><PixelSprite sprite={TEMPLATES.ghost} className="size-8" /> Boo Bot says hi</span>
            <span aria-hidden className="absolute -bottom-5 -left-12 hidden items-center gap-2.5 rounded-2xl border border-line bg-white py-2.5 pl-3 pr-3 text-[13px] font-semibold shadow-float motion-safe:animate-bob xl:flex" style={{ animationDelay: "-1.6s" }}><PixelSprite sprite={TEMPLATES.cat} className="size-8" /> Pixel avatar ready</span>
          </div>
        </section>
        <section aria-labelledby="fresh" className="pt-4">
          <div className="flex items-end justify-between gap-4">
            <div><h2 id="fresh" className="text-[28px] font-semibold tracking-tight">{live ? "Fresh launches" : "See what Sprylo makes"}</h2><p className="mt-1 text-[15px] text-muted">{live ? "Every token here came with its own pixel agent." : "Examples to try. None of these were launched, but their agents love a chat."}</p></div>
            <Link href="/explore" className="inline-flex shrink-0 items-center gap-2 text-[15px] font-semibold hover:underline">View all <Icon name="arrow" size={17} /></Link>
          </div>
          {tokens.length ? <div className="mt-4 grid gap-4.5 sm:grid-cols-2 xl:grid-cols-4">{tokens.map((t) => <SmallCard key={t.id} token={t} />)}</div>
            : <p className="card mt-4 p-8 text-center text-body">No launches yet. <Link href="/create" className="font-semibold underline">Create the first one</Link>.</p>}
        </section>
        <HowItWorks />
      </div>
    </div>
  );
}
