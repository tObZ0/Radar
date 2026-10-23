"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { CHAINS, DEFAULT_CHAIN_SLUG, type ChainConfig } from "@radar/chains";

const Ctx = createContext<{ chain: ChainConfig; setChain: (slug: string) => void; chains: ChainConfig[] }>({
  chain: CHAINS[0]!,
  setChain: () => {},
  chains: CHAINS,
});

/** Global network selection, persisted per browser. Pages may also take the chain from their URL. */
export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [slug, setSlug] = useState(DEFAULT_CHAIN_SLUG);
  useEffect(() => {
    try {
      const s = localStorage.getItem("radar-chain");
      if (s && CHAINS.some((c) => c.slug === s)) setSlug(s);
    } catch {}
  }, []);
  const setChain = (s: string) => {
    if (!CHAINS.some((c) => c.slug === s)) return;
    setSlug(s);
    try {
      localStorage.setItem("radar-chain", s);
    } catch {}
  };
  const chain = CHAINS.find((c) => c.slug === slug) ?? CHAINS[0]!;
  return <Ctx.Provider value={{ chain, setChain, chains: CHAINS }}>{children}</Ctx.Provider>;
}
export const useNetwork = () => useContext(Ctx);
