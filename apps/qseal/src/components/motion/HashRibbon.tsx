"use client";
/**
 * A scrolling ribbon showing a real SHA-256 hash chain: each link is the hash of the one before,
 * starting from the genesis block hash. Exactly the operation a Qseal is built from.
 */
import { useEffect, useState } from "react";
import { sha256 } from "@noble/hashes/sha256";
import { fromHex, toHex } from "@/lib/seal";

const GENESIS = "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f";

function buildChain(n: number): string[] {
  const out: string[] = [];
  let h = fromHex(GENESIS);
  for (let i = 0; i < n; i++) { h = sha256(h); out.push(toHex(h)); }
  return out;
}

export function HashRibbon() {
  const [links, setLinks] = useState<string[]>([]);
  useEffect(() => setLinks(buildChain(24)), []);
  const items = links.length ? links : Array.from({ length: 24 }, () => "·".repeat(16));
  const row = (
    <div className="flex shrink-0 items-center">
      <span className="px-4 font-mono text-xs text-btc">H⁰ = Bitcoin genesis</span>
      {items.map((h, i) => (
        <span key={i} className="flex items-center">
          <span className="px-2 text-muted/50">→</span>
          <span className="font-mono text-xs">
            <span className="text-muted">H{superscript(i + 1)} </span>
            <span style={{ color: i % 2 ? "#3be3f0cc" : "#e7ecf3b3" }}>{h.slice(0, 16)}</span>
          </span>
        </span>
      ))}
      <span className="px-6 text-muted/50">·</span>
    </div>
  );
  return (
    <div className="relative overflow-hidden border-y border-line bg-panel/60 py-3" aria-label="Live SHA-256 hash chain from the Bitcoin genesis block">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-ink to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-ink to-transparent" />
      <div className="marquee flex w-max">{row}{row}</div>
    </div>
  );
}

function superscript(n: number): string {
  const map = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  return String(n).split("").map((d) => map[Number(d)]).join("");
}
