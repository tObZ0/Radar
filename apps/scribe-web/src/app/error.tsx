"use client";
import { useEffect } from "react";
import { Button } from "@/components/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const provider = /^\[[\w.-]+\]/.test(error.message);
  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center">
      <div className="eyebrow mb-3">Something went wrong</div>
      <h1 className="serif text-3xl">{provider ? "A data source did not answer" : "This page could not be read"}</h1>
      <p className="mt-3 text-sm leading-relaxed text-stone">
        {provider ? "Scribe would rather show nothing than guess. The provider may be rate-limiting or briefly unavailable." : "The error was logged."} {error.digest && <span className="font-mono">({error.digest})</span>}
      </p>
      {provider && <p className="mt-2 font-mono text-xs text-stone">{error.message.slice(0, 200)}</p>}
      <Button className="mt-6" onClick={reset}>Try again</Button>
    </main>
  );
}
