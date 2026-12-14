"use client";
/** "Share card" button: draws the card in the browser, shows it, then share / download / post. */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { type CardSpec, cardCopy, renderCard } from "@/lib/share-card";

export function ShareCardButton({ spec, link, className, label = "Make a share card" }: { spec: CardSpec; link?: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let off = false;
    setErr(null);
    renderCard(spec).then((b) => { if (off) return; setBlob(b); setUrl(URL.createObjectURL(b)); }).catch((e) => !off && setErr(String(e?.message ?? e)));
    return () => { off = true; };
  }, [open, spec]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const copy = cardCopy(spec);
  const text = `${copy.title}${copy.sub ? `. ${copy.sub}` : ""}`;
  const file = blob ? new File([blob], "sealpay.png", { type: "image/png" }) : null;
  const canShareFile = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? "rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60"}>{label}</button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setOpen(false)} role="dialog" aria-modal aria-label="Share card">
          <div className="w-full max-w-2xl rounded-2xl border border-line bg-night-2 p-5 text-left" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><div className="eyebrow">Share card</div><button type="button" onClick={() => setOpen(false)} className="text-faint hover:text-ink" aria-label="Close">✕</button></div>
            <div className="mt-4 aspect-[1200/630] w-full overflow-hidden rounded-xl border border-line bg-night">
              {url ? <img src={url} alt={text} className="h-full w-full" /> : <div className="flex h-full items-center justify-center text-sm text-faint">{err ?? "Drawing…"}</div>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {canShareFile && (
                <button type="button" onClick={() => navigator.share({ files: [file!], text: link ? `${text} ${link}` : text }).catch(() => {})} className="rounded-full bg-wax px-5 py-2.5 text-sm text-ink hover:bg-wax-hi">Share</button>
              )}
              {url && <a href={url} download="sealpay.png" className={`rounded-full px-5 py-2.5 text-sm ${canShareFile ? "border border-line-strong hover:border-brass/60" : "bg-wax text-ink hover:bg-wax-hi"}`}>Download</a>}
              <a href={`https://x.com/intent/post?text=${encodeURIComponent(link ? `${text}\n\n${link}` : text)}`} target="_blank" rel="noreferrer noopener" className="rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60">Post on X</a>
            </div>
            <p className="mt-3 text-xs text-faint">Drawn on your device; nothing is uploaded. On X, attach the downloaded image to the post.{link ? " The post includes the envelope link: anyone who sees it can open it." : ""}</p>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
