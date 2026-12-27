"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type MouseEvent } from "react";
import { Dot } from "./bits";
import { Icon } from "./icons";
import { WalletButton } from "./wallet";

const NAV = [["/", "Home"], ["/explore", "Explore"], ["/create", "Create"], ["/#how-it-works", "How it works"]] as const;

function ChainPill({ className = "" }: { className?: string }) {
  const { data, isError } = useQuery({
    queryKey: ["status"], refetchInterval: 60_000, retry: false,
    queryFn: async () => (await fetch("/api/status")).json() as Promise<{ chain: boolean }>,
  });
  const down = isError || data?.chain === false;
  return (
    <span title={down ? "Robinhood Chain is not answering right now" : data ? "Robinhood Chain is online" : "Checking Robinhood Chain"}
      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-line bg-white px-3.5 py-2 text-sm text-body ${className}`}>
      <Dot className={down ? "bg-amber-500" : data ? "bg-online" : "bg-[#c4c8d6]"} /> Robinhood Chain
      <span className="sr-only">{down ? "not answering" : data ? "online" : ""}</span>
    </span>
  );
}

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href) || (href === "/explore" && path.startsWith("/token")));

  // Links within the home page scroll here instead of in the router, which ignores a repeated
  // address and can be interrupted by a scroll that is still running.
  const onNav = (e: MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    setOpen(false);
    if (path !== "/" || (href !== "/" && !href.startsWith("/#"))) return;
    e.preventDefault();
    if (location.pathname + location.hash !== href) history.pushState(null, "", href);
    // By the next frame the phone menu has closed and the page has moved up.
    requestAnimationFrame(() => (href === "/" ? window.scrollTo({ top: 0 }) : document.getElementById(href.slice(2))?.scrollIntoView()));
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-[75px] max-w-[1392px] items-center justify-between gap-4 px-4 sm:px-8">
        <Link href="/" onClick={(e) => onNav(e, "/")} className="flex items-center gap-2.5" aria-label="Sprylo home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={38} height={38} />
          <span className="text-[25px] font-bold leading-none tracking-[-0.05em]">sprylo</span>
        </Link>
        <nav aria-label="Main" className="hidden rounded-full bg-mist p-[5px] lg:flex">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} onClick={(e) => onNav(e, href)} aria-current={active(href) ? "page" : undefined}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-[15px] font-medium transition ${active(href) ? "bg-white shadow-sm" : "text-body hover:text-ink"}`}>{label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2.5">
          <ChainPill className="max-xl:hidden" />
          <WalletButton className="max-sm:hidden" />
          <Link href="/create" className="btn btn-dark px-4 py-2.5 text-[15px] sm:px-4.5">Launch a token <Icon name="arrow" size={17} className="hidden sm:block" /></Link>
          <button type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(!open)} className="rounded-full border border-line p-2.5 lg:hidden">
            <Icon name={open ? "close" : "menu"} size={20} />
          </button>
        </div>
      </div>
      {open && (
        <div id="mobile-menu" className="border-t border-line bg-white px-4 pb-5 pt-3 sm:px-8 lg:hidden">
          <nav aria-label="Mobile" className="flex flex-col">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} onClick={(e) => onNav(e, href)} aria-current={active(href) ? "page" : undefined}
                className={`rounded-xl px-3 py-3 text-base font-medium ${active(href) ? "bg-mist" : "text-body"}`}>{label}</Link>
            ))}
          </nav>
          <div className="mt-3 flex flex-wrap items-center gap-2.5"><ChainPill /><WalletButton className="sm:hidden" /></div>
        </div>
      )}
    </header>
  );
}
