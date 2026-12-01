import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // midnight: near-black with a faint indigo cast
        ink: {
          950: "#06060B",
          900: "#0A0A12",
          850: "#0F0F19",
          800: "#14141F",
          750: "#1A1A27",
          700: "#222231",
          600: "#2D2D3F",
        },
        moon: "#EDE9FF",
        dusk: "#F0B27A", // warm counterpoint used sparingly (bond / value highlights)
        line: "rgba(255,255,255,0.07)",
        "line-strong": "rgba(255,255,255,0.12)",
        fg: { DEFAULT: "#ECECF1", muted: "#9A9AA6", faint: "#6B6B76" },
        violet: { 200: "#DCD5FF", 300: "#C4BBFF", 400: "#A496FF", 500: "#8B7AF5", 600: "#7262DE", 900: "#221D3D" },
        ok: "#5FD39A",
        warn: "#E8B95A",
        bad: "#EF7171",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 0 rgba(255,255,255,0.04) inset, 0 12px 32px -12px rgba(0,0,0,0.6)",
        lift: "0 1px 0 0 rgba(255,255,255,0.06) inset, 0 24px 60px -20px rgba(0,0,0,0.8)",
        focus: "0 0 0 3px rgba(139,122,245,0.28)",
      },
      borderRadius: { xl: "14px", "2xl": "18px" },
      letterSpacing: { tightish: "-0.012em" },
      transitionTimingFunction: { soft: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      keyframes: {
        drift: { "0%,100%": { transform: "translate3d(0,0,0) scale(1)" }, "50%": { transform: "translate3d(4%,-3%,0) scale(1.08)" } },
        shimmer: { "0%": { backgroundPosition: "200% 50%" }, "100%": { backgroundPosition: "-200% 50%" } },
        twinkle: { "0%,100%": { opacity: "1", transform: "scale(1) rotate(0deg)" }, "50%": { opacity: ".65", transform: "scale(.82) rotate(45deg)" } },
        rise: { from: { opacity: "0", transform: "translateY(14px)" }, to: { opacity: "1", transform: "none" } },
        orbit: { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        drift: "drift 22s ease-in-out infinite",
        "drift-slow": "drift 34s ease-in-out infinite reverse",
        shimmer: "shimmer 9s linear infinite",
        twinkle: "twinkle 4.5s ease-in-out infinite",
        rise: "rise .8s cubic-bezier(.2,.8,.2,1) both",
        orbit: "orbit 60s linear infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
