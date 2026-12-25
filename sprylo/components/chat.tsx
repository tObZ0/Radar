"use client";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { LIMITS } from "@/lib/config";
import { Icon } from "./icons";

export function Bubble({ role, avatar, children }: { role: "user" | "assistant"; avatar?: ReactNode; children: ReactNode }) {
  if (role === "user") {
    return <div className="flex justify-end pl-10"><p className="whitespace-pre-wrap break-words rounded-[18px] rounded-br-[4px] bg-ink px-[15px] py-3 text-[15px] leading-[22px] text-white [overflow-wrap:anywhere]"><span className="sr-only">You: </span>{children}</p></div>;
  }
  return (
    <div className="flex items-end gap-2.5 pr-8">
      {avatar}
      <div className="whitespace-pre-wrap rounded-[18px] rounded-bl-[4px] bg-mist px-[15px] py-3 text-[15px] leading-[22px] text-[#23262f] [overflow-wrap:anywhere]">{children}</div>
    </div>
  );
}

export const Typing = ({ avatar, label }: { avatar?: ReactNode; label: string }) => (
  <Bubble role="assistant" avatar={avatar}>
    <span className="flex items-center gap-1.5 py-1">
      {[0, 1, 2].map((i) => <span key={i} className="size-2 animate-blink rounded-[2px] bg-violet" style={{ animationDelay: `${i * 0.2}s` }} />)}
      <span className="ml-1 text-sm text-muted">{label}</span>
    </span>
  </Bubble>
);

/** A scrolling message list that stays at the newest message. */
export function Thread({ watch, className = "", children }: { watch: unknown; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: first.current ? "instant" : "smooth" });
    first.current = false;
  }, [watch]);
  return <div ref={box} role="log" aria-live="polite" tabIndex={0} aria-label="Conversation" className={`flex flex-col gap-3.5 overflow-y-auto overscroll-contain ${className}`}>{children}</div>;
}

export function Chips({ items, onPick, disabled, solid }: { items: string[]; onPick: (s: string) => void; disabled?: boolean; solid?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s) => (
        <button key={s} type="button" disabled={disabled} onClick={() => onPick(s)}
          className={`rounded-full border px-3 py-1.5 text-left text-[13px] transition disabled:opacity-50 ${solid ? "border-[#d6d1ff] bg-[#f8f7ff] font-medium text-violetink hover:bg-ink hover:text-lime" : "border-dashed border-[#c9ccda] bg-white text-body hover:border-ink hover:text-ink"}`}>{s}</button>
      ))}
    </div>
  );
}

/** onSend resolves to false when sending failed, and the text is put back. */
export function Composer({ placeholder, pending, onSend, disabled }: { placeholder: string; pending: boolean; disabled?: boolean; onSend: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const id = useId();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || pending || disabled) return;
    setText("");
    if (!(await onSend(value))) setText((now) => now || value);
  };
  const left = LIMITS.message - text.length;
  return (
    <form onSubmit={submit} className="flex items-center gap-2 rounded-[18px] border border-line bg-white py-2 pl-4 pr-2 focus-within:border-violet">
      <label htmlFor={id} className="sr-only">{placeholder}</label>
      {/* 16px text stops iOS from zooming in on focus. */}
      <input id={id} value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.message} placeholder={placeholder} disabled={disabled} autoComplete="off" enterKeyHint="send"
        className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#7d8294] sm:text-[15px]" />
      {left <= 80 && <span className="text-xs text-muted">{left}</span>}
      <button type="submit" aria-label="Send" disabled={!text.trim() || pending || disabled} className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-lime transition hover:brightness-95 disabled:cursor-not-allowed"><Icon name="up" size={19} /></button>
    </form>
  );
}

export const ChatNote = ({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" }) => (
  <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-[13px] leading-5 ${tone === "error" ? "bg-red-50 text-red-800" : "bg-violetsoft text-violetink"}`}>{children}</p>
);
