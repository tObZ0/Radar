"use client";
/**
 * A timed envelope before its time: sealed, with a countdown. At the moment it opens,
 * the page fetches that moment's drand beacon, decrypts the envelope key and hands
 * over to the ordinary opening flow.
 */
import { useEffect, useState } from "react";
import { Envelope } from "@/components/envelope";
import { type TimedLink, TooEarlyError, revealedHash, timeForRound, unlock } from "@/lib/timelock";

function parts(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}
const pad = (n: number) => String(n).padStart(2, "0");

export function TimedOpen({ link, onUnlocked }: { link: TimedLink; onUnlocked: (hash: string) => void }) {
  const opensAt = timeForRound(link.sealed.round);
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState<"waiting" | "unlocking" | "retrying" | "broken">("waiting");
  const [w, setW] = useState(520);

  useEffect(() => {
    const f = () => setW(Math.min(540, window.innerWidth - 40));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  const due = now >= opensAt;
  useEffect(() => {
    if (!due) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = async () => {
      setStatus((s) => (s === "waiting" ? "unlocking" : s));
      try {
        const secret = await unlock(link.sealed);
        const h = revealedHash(link, secret);
        if (off) return;
        if (!h) { setStatus("broken"); return; }
        onUnlocked(h);
      } catch (e) {
        if (off) return;
        // The beacon can lag its scheduled time by a few seconds, and relays can hiccup.
        setStatus(e instanceof TooEarlyError ? "unlocking" : "retrying");
        timer = setTimeout(attempt, 3000);
      }
    };
    attempt();
    return () => { off = true; clearTimeout(timer); };
  }, [due, link, onUnlocked]);

  const { d, h, m, s } = parts(opensAt - now);
  const when = new Date(opensAt);
  const group = !!link.n;

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-24 pt-4 text-center">
      <div className="eyebrow">{group ? `Timed · for the group · ${link.n} shares` : link.to ? `Timed · for ${link.to}` : "A timed envelope"}</div>
      <h1 className="rise mt-3 font-serif text-[clamp(40px,7vw,72px)] leading-none">
        {link.from ? <>{link.from} sent {group ? "the group" : "you"}<br />an envelope.</> : <>An envelope,<br />sealed until later.</>}
      </h1>

      <div className="mt-10 flex items-end justify-center gap-3 font-mono sm:gap-5" aria-live="polite">
        {[[d, "days"], [h, "hours"], [m, "min"], [s, "sec"]].map(([v, label]) => (
          <div key={label as string} className="flex flex-col items-center">
            <span className="text-[clamp(34px,7vw,64px)] leading-none tabular-nums text-ink">{label === "days" ? v : pad(v as number)}</span>
            <span className="mt-2 text-[10px] uppercase tracking-[.2em] text-faint">{label}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 text-sm text-muted">
        Opens {when.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} at {when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
      </p>

      <div className="relative mt-12 text-left">
        <Envelope width={w} sealed sealHint="Sealed until it opens" letter={null} />
      </div>

      <div className="mt-10 w-full max-w-md">
        {!due && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-sm text-muted">
            <p><span className="text-ink">Nobody can open this early.</span> Its key is locked with a timelock that only unlocks when the drand network publishes its signature for that exact moment.</p>
            <p className="mt-3 text-faint">Keep this link. Come back then, or leave this page open: it opens on its own.</p>
          </div>
        )}
        {due && status !== "broken" && (
          <p className="animate-pulse text-muted">{status === "retrying" ? "Still unlocking… reaching the drand network" : "Unlocking…"}</p>
        )}
        {status === "broken" && <p className="text-wax-hi">This link unlocked, but what&apos;s inside isn&apos;t a Sealpay envelope. Ask the sender for the link again.</p>}
      </div>
    </div>
  );
}
