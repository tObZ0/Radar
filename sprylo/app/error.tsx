"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-5 px-6 py-24 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">This page could not load</h1>
      <p className="text-body">Something went wrong on our side. Nothing you saved was lost.</p>
      <button type="button" onClick={reset} className="btn btn-dark px-5 py-3">Try again</button>
    </div>
  );
}
