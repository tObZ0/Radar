import Link from "next/link";
import { isNew, shortAddress } from "@/lib/config";
import type { Token } from "@/lib/types";
import { ExampleTag, PixelTag } from "./bits";
import { CopyButton } from "./copy-button";
import { Icon } from "./icons";
import { Avatar, PixelSprite } from "./sprite";

// Each card is one large link (the title's ::after), with the copy and chat controls above it.
const stretch = "after:absolute after:inset-0 after:content-['']";

function Foot({ token, dark }: { token: Token; dark?: boolean }) {
  return (
    <div className={`mt-auto flex items-center justify-between gap-2 border-t pt-3 ${dark ? "border-white/15" : "border-line"}`}>
      <span className={`relative z-10 flex items-center gap-1 font-mono text-[13px] ${dark ? "text-[#aeb3c4]" : "text-muted"}`}>
        {shortAddress(token.address)}
        <CopyButton text={token.address} label={token.isExample ? `Copy the placeholder address of ${token.name}` : `Copy the contract address of ${token.name}`} className={dark ? "text-[#aeb3c4]! hover:bg-white/10! hover:text-white!" : ""} />
      </span>
      <Link href={`/token/${token.slug}#chat`} aria-label={`Chat with ${token.name}`} className={`btn relative z-10 px-3 py-1.5 text-[13px] ${dark ? "btn-lime" : "bg-mist hover:bg-line"}`}>
        <Icon name="chat" size={15} /> {dark ? "Chat with agent" : "Chat"}
      </Link>
    </div>
  );
}

export function SmallCard({ token }: { token: Token }) {
  return (
    <article className="card relative flex min-h-[206px] flex-col gap-3.5 rounded-[22px] p-4 transition hover:shadow-card">
      <div className="flex items-center gap-3.5">
        <Avatar sprite={token.sprite} className="size-[68px] rounded-[14px]" />
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold tracking-tight"><Link href={`/token/${token.slug}`} className={stretch}>{token.name}</Link></h3>
          <p className="flex items-center gap-2 font-mono text-[13px] text-muted">${token.ticker} {token.isExample && <ExampleTag className="font-sans" />}</p>
        </div>
      </div>
      <p className="line-clamp-2 text-sm leading-5 text-body">{token.tagline}</p>
      <Foot token={token} />
    </article>
  );
}

export function TokenCard({ token }: { token: Token }) {
  return (
    <article className="card relative flex flex-col overflow-hidden rounded-[22px] transition hover:shadow-card">
      <div className="relative grid h-[150px] place-items-center" style={{ background: token.sprite.bg }}>
        <PixelSprite sprite={token.sprite} className="size-[104px]" />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          {!token.isExample && isNew(token.createdAt) && <PixelTag>New</PixelTag>}
          {token.isExample && <ExampleTag />}
        </div>
        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium"><Icon name="chat" size={14} /> Agent</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="truncate text-lg font-semibold tracking-tight"><Link href={`/token/${token.slug}`} className={stretch}>{token.name}</Link></h3>
          <span className="font-mono text-[13px] text-muted">${token.ticker}</span>
        </div>
        <p className="mb-1 line-clamp-2 min-h-10 text-sm leading-5 text-body">{token.tagline}</p>
        <Foot token={token} />
      </div>
    </article>
  );
}

export function FeaturedCard({ token }: { token: Token }) {
  return (
    <article className="relative flex flex-col overflow-hidden rounded-[22px] bg-ink text-white sm:col-span-2 sm:flex-row">
      <div className="grid min-h-[190px] place-items-center bg-[#1c202c] sm:w-[250px] sm:shrink-0">
        {/* A faint light edge keeps dark outlines visible on this panel. */}
        <PixelSprite sprite={token.sprite} className="size-[168px] drop-shadow-[0_0_1px_rgb(255_255_255/0.35)]" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-4 p-6">
        <div className="flex items-center gap-2"><p className="font-pixel text-sm uppercase tracking-wide text-lime">Featured agent</p>{token.isExample && <ExampleTag className="border-white/20! bg-transparent! text-[#c9cddb]!" />}</div>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[26px] font-semibold leading-8 tracking-tight"><Link href={`/token/${token.slug}`} className={stretch}>{token.name}</Link></h3>
          <span className="font-mono text-[13px] text-[#aeb3c4]">${token.ticker}</span>
        </div>
        <p className="line-clamp-3 text-[15px] leading-[22px] text-[#c0c4d2]">{token.tagline} Chat with its pixel agent.</p>
        <div className="mt-2"><Foot token={token} dark /></div>
      </div>
    </article>
  );
}
