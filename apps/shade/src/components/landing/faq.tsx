"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Plus } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

const items = [
  {
    q: "Is SHADE a mixer?",
    a: "No. Nothing is pooled and no one else's funds touch yours. Each payment goes directly from the sender to an address that belongs only to you. SHADE makes that address impossible for outsiders to connect to your identity.",
  },
  {
    q: "Where are my keys?",
    a: "Your stealth keys are derived in this browser tab from a signature your wallet produces. They are held in memory only, locked automatically when idle, and wiped when the tab closes. The same wallet always reproduces the same keys, so you can recover on any device.",
  },
  {
    q: "Which assets can I receive?",
    a: "Native HYPE and ERC-20 tokens on Elysium. For token payments the sender attaches a small HYPE gas allowance to the one-time address, so you can collect without funding it from a wallet that would reveal you.",
  },
  {
    q: "Is it compatible with other stealth wallets?",
    a: "Yes. SHADE implements ERC-5564 scheme 1 (secp256k1 with view tags) and the ERC-6538 registry, using the canonical contracts already deployed on Elysium. Payments announced by other compliant apps are discovered by SHADE and vice versa.",
  },
  {
    q: "What does SHADE not hide?",
    a: "The sender's address, the amount and the time of each payment remain public. Collecting into a wallet linked to you, or collecting immediately after a payment, can re-link it. SHADE warns you in both cases.",
  },
  {
    q: "Is there a server?",
    a: "No. SHADE is a static web app that talks directly to Elysium's public RPC. Invoices and history are encrypted with a key derived from your viewing key and stored only in this browser.",
  },
  {
    q: "Is it audited?",
    a: "Not yet. The cryptography uses the audited noble-curves library and is tested against the ScopeLift reference implementation of ERC-5564, but the application is beta software. Start with small amounts.",
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-line border-y border-line">
      {items.map((it, i) => {
        const isOpen = open === i;
        return (
          <div key={it.q}>
            <button className="flex w-full items-center justify-between gap-6 py-6 text-left" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
              <span className={cn("text-lg transition-colors md:text-xl", isOpen ? "text-bone" : "text-silver")}>{it.q}</span>
              <Plus className={cn("size-4 shrink-0 text-mist transition-transform duration-300", isOpen && "rotate-45 text-bone")} />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                  <p className="max-w-2xl pb-7 leading-relaxed text-mist">{it.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
