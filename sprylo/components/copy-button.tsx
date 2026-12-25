"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard access is blocked on plain http and in some in-app browsers.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

export function CopyButton({ text, label, className = "", showText }: { text: string; label: string; className?: string; showText?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), 1600);
    return () => clearTimeout(t);
  }, [state]);
  const words = state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : null;
  return (
    <button type="button" aria-label={words ?? label} title={words ?? label} onClick={async () => setState((await copyText(text)) ? "copied" : "failed")}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg p-1.5 text-body transition hover:bg-mist hover:text-ink ${className}`}>
      <Icon name={state === "copied" ? "check" : "copy"} size={16} className={state === "copied" ? "text-[#2a9d5f]" : ""} />
      {showText && <span className="text-sm font-semibold">{words ?? "Copy"}</span>}
      <span role="status" className="sr-only">{words}</span>
    </button>
  );
}
