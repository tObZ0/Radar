"use client";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-24 sm:px-6" role="alert">
      <h1 className="text-3xl font-semibold tracking-tight">This page stopped working</h1>
      <p className="mt-3 text-muted">Keys and history in this tab are still in memory. Trying again will not erase them; reloading will.</p>
      <Button className="mt-6" onClick={reset}>Try again</Button>
    </div>
  );
}
