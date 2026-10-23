"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

type Theme = "dark" | "light" | "system";
const Ctx = createContext<{ theme: Theme; resolved: "dark" | "light"; setTheme: (t: Theme) => void }>({ theme: "dark", resolved: "dark", setTheme: () => {} });

const read = (): Theme => {
  try {
    return (localStorage.getItem("radar-theme") as Theme) || "dark";
  } catch {
    return "dark";
  }
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");
  const [resolved, setResolved] = useState<"dark" | "light">("dark");
  useEffect(() => setThemeState(read()), []);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const r = theme === "system" ? (mq.matches ? "dark" : "light") : theme;
      setResolved(r);
      document.documentElement.classList.toggle("dark", r === "dark");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem("radar-theme", t);
    } catch {}
  }, []);
  return <Ctx.Provider value={{ theme, resolved, setTheme }}>{children}</Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);

/** Inline script to set the theme class before paint (avoids flash). */
export const themeScript = `try{var t=localStorage.getItem("radar-theme")||"dark";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){document.documentElement.classList.add("dark")}`;
