"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/** Fades/slides children in when scrolled into view (once). */
export function Reveal({ children, className, delay = 0, as: Tag = "div" }: { children: React.ReactNode; className?: string; delay?: number; as?: "div" | "li" | "section" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref as never} style={{ transitionDelay: `${delay}ms` }} className={clsx("transition-all duration-700 ease-out", shown ? "translate-y-0 opacity-100 blur-0" : "translate-y-5 opacity-0 blur-[2px]", className)}>
      {children}
    </Tag>
  );
}

/** A line of text that gets redacted by a sweeping censor bar when scrolled into view. */
export function Redact({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setTimeout(() => setOn(true), delay); io.disconnect(); } }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [delay]);
  return (
    <span ref={ref} className="group/redact relative inline-block">
      <span>{children}</span>
      <span aria-hidden className={clsx("absolute inset-y-[1px] left-0 rounded-[2px] bg-black ring-1 ring-accent/40 transition-[width] duration-700 ease-in-out group-hover/redact:w-0", on ? "w-full" : "w-0")} />
    </span>
  );
}

/** Card whose surface lights up under the cursor. */
export function Spotlight({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        ref.current!.style.setProperty("--mx", `${e.clientX - r.left}px`);
        ref.current!.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      className={clsx("group/spot relative overflow-hidden", className)}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100" style={{ background: "radial-gradient(380px circle at var(--mx) var(--my), rgba(143,124,242,0.13), transparent 60%)" }} />
      <div className="relative">{children}</div>
    </div>
  );
}
