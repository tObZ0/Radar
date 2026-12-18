import Link from "next/link";
import { GlobalSearch } from "@/components/client/search";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center">
      <div className="eyebrow mb-3">Not found</div>
      <h1 className="serif text-3xl">Nothing is written here</h1>
      <p className="mt-3 text-sm leading-relaxed text-stone">The block, transaction, rune or inscription you asked for does not exist, or Scribe has not seen it. Try a search.</p>
      <div className="mx-auto mt-6 max-w-md text-left"><GlobalSearch large /></div>
      <Link href="/" className="mt-6 inline-block text-sm text-ink-2 underline underline-offset-4 hover:text-ink">Back to the dashboard</Link>
    </main>
  );
}
