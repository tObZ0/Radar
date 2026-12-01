"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./ui";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Slow-drifting, twinkling starfield with an occasional shooting star. Pauses when off-screen. */
export function Starfield({ className, density = 0.00016 }: { className?: string; density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let w = 0,
      h = 0,
      raf = 0,
      visible = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    type Star = { x: number; y: number; r: number; p: number; s: number; tint: number };
    let stars: Star[] = [];
    let meteor: { x: number; y: number; vx: number; vy: number; life: number } | null = null;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(w * h * density);
      stars = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() < 0.08 ? 1.2 + Math.random() * 0.6 : 0.4 + Math.random() * 0.7,
        p: Math.random() * Math.PI * 2,
        s: 0.4 + Math.random() * 1.2,
        tint: Math.random(),
      }));
    }

    function frame(t: number) {
      ctx.clearRect(0, 0, w, h);
      const still = reduced();
      for (const st of stars) {
        const tw = still ? 0.7 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(st.p + t * 0.001 * st.s));
        const y = still ? st.y : (st.y + t * 0.0025 * st.s) % h; // very slow drift
        ctx.globalAlpha = tw * (0.35 + st.r * 0.35);
        ctx.fillStyle = st.tint > 0.85 ? "#C4BBFF" : st.tint < 0.05 ? "#F0B27A" : "#EDE9FF";
        ctx.beginPath();
        ctx.arc(st.x, y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) {
        if (!meteor && Math.random() < 0.0025) {
          meteor = { x: Math.random() * w * 0.7 + w * 0.2, y: Math.random() * h * 0.3, vx: -5.5, vy: 2.2, life: 1 };
        }
        if (meteor) {
          const m = meteor;
          const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 16, m.y - m.vy * 16);
          g.addColorStop(0, `rgba(237,233,255,${0.8 * m.life})`);
          g.addColorStop(1, "rgba(237,233,255,0)");
          ctx.globalAlpha = 1;
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(m.x - m.vx * 16, m.y - m.vy * 16);
          ctx.stroke();
          m.x += m.vx;
          m.y += m.vy;
          m.life -= 0.012;
          if (m.life <= 0 || m.x < -50 || m.y > h + 50) meteor = null;
        }
      }
      ctx.globalAlpha = 1;
      if (visible && !still) raf = requestAnimationFrame(frame);
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [density]);
  return <canvas ref={ref} aria-hidden className={cx("pointer-events-none absolute inset-0 h-full w-full", className)} />;
}

/** Fades children up when they scroll into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          el.classList.add("in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={cx("reveal", className)} style={{ ["--d" as string]: `${delay}ms` }}>
      {children}
    </div>
  );
}

/** One global listener feeding --mx/--my to any `.spot` element under the cursor. */
export function SpotlightTracker() {
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.(".spot") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  return null;
}

/** Counts a number up from 0 the first time it becomes visible. */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString() }: { value: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduced()) return setN(value);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 1100);
        setN(value * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(ref.current!);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);
  return <span ref={ref}>{format(n)}</span>;
}

/**
 * The core idea, animated: value flows wallet → pool → relayer → launch,
 * while the identity link from the wallet is visibly cut at the pool.
 */
export function FlowDiagram() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (reduced()) return;
    const t = setInterval(() => setStep((s) => (s + 1) % 4), 2600);
    return () => clearInterval(t);
  }, []);
  const nodes = [
    { x: 70, label: "Your wallet", sub: "deposits a note" },
    { x: 290, label: "Shielded pool", sub: "zk proof · nullifier" },
    { x: 510, label: "Relayer", sub: "pays gas" },
    { x: 730, label: "Your token", sub: "bond locked" },
  ];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-ink-900/70 p-4 shadow-card sm:p-8">
      <svg viewBox="0 0 800 250" className="w-full" role="img" aria-label="Funds flow from your wallet through the shielded pool and a relayer to your token, while the link to your wallet is broken at the pool">
        <defs>
          <linearGradient id="flow" x1="0" x2="1">
            <stop offset="0" stopColor="#A496FF" stopOpacity="0" />
            <stop offset=".5" stopColor="#A496FF" />
            <stop offset="1" stopColor="#A496FF" stopOpacity="0" />
          </linearGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* value path */}
        <path d="M70 90 H730" stroke="rgba(255,255,255,.08)" strokeWidth="2" />
        <path d="M70 90 H730" stroke="url(#flow)" strokeWidth="2" strokeDasharray="60 600" className="[animation:dash_3.2s_linear_infinite]" />
        {/* identity link: solid from wallet, cut at the pool */}
        <path d="M70 190 H250" stroke="#F0B27A" strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="4 6" />
        <g transform="translate(270 190)" className={step >= 1 ? "opacity-100 transition-opacity duration-700" : "opacity-30 transition-opacity duration-700"}>
          <path d="M-8 -8 L8 8 M8 -8 L-8 8" stroke="#F0B27A" strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <path d="M290 190 H730" stroke="rgba(255,255,255,.06)" strokeWidth="1.5" strokeDasharray="4 6" />
        <text x="70" y="216" fill="#F0B27A" fillOpacity=".75" fontSize="11" fontFamily="var(--font-mono)">identity link</text>
        <text x="300" y="216" fill="#6B6B76" fontSize="11" fontFamily="var(--font-mono)">no on-chain link past the pool</text>
        {nodes.map((n, i) => (
          <g key={n.label} transform={`translate(${n.x} 90)`}>
            <circle r="26" fill="#0F0F19" stroke={step === i ? "#A496FF" : "rgba(255,255,255,.12)"} strokeWidth="1.5" className="transition-all duration-500" />
            {step === i && <circle r="26" fill="none" stroke="#A496FF" strokeOpacity=".35" strokeWidth="8" filter="url(#glow)" />}
            <circle r="4" fill={step === i ? "#EDE9FF" : i === 3 ? "#A496FF" : "#6B6B76"} className="transition-all duration-500" />
            <text y="-42" textAnchor="middle" fill={step === i ? "#ECECF1" : "#9A9AA6"} fontSize="14" fontWeight="600" className="transition-all duration-500">
              {n.label}
            </text>
            <text y="52" textAnchor="middle" fill="#6B6B76" fontSize="11.5">
              {n.sub}
            </text>
          </g>
        ))}
      </svg>
      <style>{`@keyframes dash{to{stroke-dashoffset:-660}}@media (prefers-reduced-motion:reduce){[class*="animation:dash"]{animation:none}}`}</style>
    </div>
  );
}
