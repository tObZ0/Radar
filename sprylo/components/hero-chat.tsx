"use client";
import Link from "next/link";
import { TEMPLATES } from "@/lib/sprites";
import type { Launch } from "@/lib/types";
import { Dot, Ticker, Trait } from "./bits";
import { Bubble, ChatNote, Chips, Composer, Thread, Typing } from "./chat";
import { Icon } from "./icons";
import { Avatar, HostAvatar } from "./sprite";
import { DEMO_NOTE, useHostChat } from "./use-host-chat";

const SAMPLE = {
  name: "Moonbrew", ticker: "BREW", sprite: TEMPLATES.moon,
  story: "Brewed on the far side of the moon, served only after midnight. Moonbrew keeps the night owls awake and the vibes warm.",
};

function Result({ launch, href }: { launch: Pick<Launch, "name" | "ticker" | "story" | "sprite">; href?: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-[22px] border border-line bg-white p-4 sm:flex-row">
      <Avatar sprite={launch.sprite} label={`Pixel avatar of ${launch.name}`} className="size-[118px] rounded-2xl" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h2 className="text-[21px] font-semibold tracking-tight">{launch.name}</h2><Ticker>{launch.ticker}</Ticker></div>
        <p className="mt-2 line-clamp-4 text-sm leading-[21px] text-body">{launch.story}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {href ? <Link href={href} className="btn btn-dark px-4 py-2 text-sm">Review and launch <Icon name="arrow" size={15} /></Link>
            : <><Trait>Pixel avatar</Trait><Trait>Own AI agent</Trait><span className="rounded-full bg-mist px-2.5 py-1 text-[13px] font-medium text-body">Ready for Pons</span></>}
        </div>
      </div>
    </div>
  );
}

export function HeroChat({ demo }: { demo: boolean }) {
  const chat = useHostChat(undefined, demo);
  const started = chat.messages.length > 0;
  const launch = chat.draft?.launch;
  return (
    <section aria-label="Chat with Sprylo" className="card relative flex flex-col shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-line p-4 sm:px-5">
        <div className="flex items-center gap-3">
          <HostAvatar className="size-[46px] rounded-[14px]" />
          <div><p className="font-semibold">Sprylo</p><p className="flex items-center gap-1.5 text-[13px] text-muted"><Dot className={chat.demo ? "bg-violet" : undefined} /> AI host agent · {chat.demo ? "preview" : "online"}</p></div>
        </div>
        <span className="rounded-full bg-mist px-3 py-1 text-[13px] font-medium text-body">{chat.pending ? "Designing a launch" : started ? "Your launch" : "Example"}</span>
      </div>
      <Thread watch={`${chat.messages.length}${chat.pending}`} className="h-[400px] p-4 sm:px-5">
        <Bubble role="assistant">Hi, I&apos;m Sprylo. What token do you want to bring to life?</Bubble>
        {!started ? (
          <>
            <Bubble role="user">a sleepy moon that runs a coffee shop for night owls</Bubble>
            <Bubble role="assistant">Love it. Here&apos;s your launch, with a pixel avatar and its own little agent.</Bubble>
            <Result launch={SAMPLE} />
          </>
        ) : (
          <>
            {chat.messages.map((m) => <Bubble key={m.id} role={m.role}>{m.content}</Bubble>)}
            {chat.pending ? <Typing label="Sprylo is thinking" /> : <Chips solid items={chat.quickReplies} onPick={chat.send} />}
            {launch && !chat.pending && <Result launch={launch} href={`/create?draft=${chat.draft!.id}`} />}
          </>
        )}
      </Thread>
      <div className="flex flex-col gap-2 p-4 pt-2 sm:px-5 sm:pb-5">
        {chat.error && <ChatNote tone="error">{chat.error}</ChatNote>}
        {chat.notice && <ChatNote>{chat.notice}</ChatNote>}
        {chat.demo && started && <ChatNote>{DEMO_NOTE}</ChatNote>}
        <Composer placeholder={launch ? "Ask Sprylo to change something…" : started ? "Reply to Sprylo…" : "Describe your token idea…"} pending={chat.pending} onSend={chat.send} />
      </div>
    </section>
  );
}
