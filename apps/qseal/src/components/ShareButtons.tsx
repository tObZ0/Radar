"use client";
import { useState } from "react";
import { X_HANDLE } from "@/lib/config";

export function ShareButtons({ text, url }: { text: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const x = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}&via=${X_HANDLE}`;
  const tg = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const cls = "rounded-lg border border-line bg-panel-2 px-4 py-2 text-sm hover:border-btc/60";
  return (
    <div className="flex flex-wrap gap-2">
      <a className={cls} href={x} target="_blank" rel="noreferrer">Share on X</a>
      <a className={cls} href={tg} target="_blank" rel="noreferrer">Share on Telegram</a>
      <button
        className={cls}
        onClick={async () => {
          await navigator.clipboard.writeText(`${text} ${url}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
