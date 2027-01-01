import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="mt-3 text-muted">The address may be mistyped, or the page may have moved.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild><Link href="/lab/keys">Open Security Lab</Link></Button>
        <Button asChild variant="secondary"><Link href="/">Go to the homepage</Link></Button>
      </div>
    </div>
  );
}
