"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-24 text-center">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted">This view failed to render. No data was substituted.</p>
      <button onClick={reset} className="rounded-md bg-raised px-3 py-1.5 text-sm shadow-[inset_0_0_0_1px_var(--color-line-strong)]">Try again</button>
    </div>
  );
}
