"use client";

import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { XLink } from "@/components/brand/x-link";

export function SiteHeader() {
  const { scrollY } = useScroll();
  const bg = useTransform(scrollY, [0, 80], ["rgba(5,5,6,0)", "rgba(5,5,6,0.72)"]);
  const border = useTransform(scrollY, [0, 80], ["rgba(235,235,240,0)", "rgba(235,235,240,0.07)"]);
  return (
    <motion.header style={{ backgroundColor: bg, borderColor: border }} className="fixed inset-x-0 top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 md:px-8">
        <Link href="/" aria-label="SHADE home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-8 text-[13px] text-mist md:flex">
          <a href="#how" className="transition hover:text-bone">How it works</a>
          <a href="#features" className="transition hover:text-bone">Features</a>
          <a href="#protocol" className="transition hover:text-bone">Protocol</a>
          <a href="#faq" className="transition hover:text-bone">FAQ</a>
        </nav>
        <div className="flex items-center gap-4">
          <XLink className="p-1 text-mist" />
          <Link href="/app">
            <Button size="sm">Open app</Button>
          </Link>
        </div>
      </div>
    </motion.header>
  );
}
