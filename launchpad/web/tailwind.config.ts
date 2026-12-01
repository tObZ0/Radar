import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#08080A",
          900: "#0C0C0F",
          850: "#111114",
          800: "#16161A",
          750: "#1B1B20",
          700: "#222228",
          600: "#2C2C34",
        },
        line: "rgba(255,255,255,0.07)",
        "line-strong": "rgba(255,255,255,0.12)",
        fg: { DEFAULT: "#ECECF1", muted: "#9A9AA6", faint: "#6B6B76" },
        violet: { 300: "#C4BBFF", 400: "#A496FF", 500: "#8B7AF5", 600: "#7262DE", 900: "#221D3D" },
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
    },
  },
  plugins: [],
} satisfies Config;
