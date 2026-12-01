import { X_HANDLE, X_URL } from "@/config/social";
import { cn } from "@/lib/cn";

export function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-3.5", className)} aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/** Link to SHADE on X. `label` shows the handle next to the icon. */
export function XLink({ className, label = false }: { className?: string; label?: boolean }) {
  return (
    <a href={X_URL} target="_blank" rel="noreferrer noopener" aria-label={`SHADE on X (@${X_HANDLE})`} className={cn("inline-flex items-center gap-2 transition hover:text-bone", className)}>
      <XIcon />
      {label && <span>@{X_HANDLE}</span>}
    </a>
  );
}
