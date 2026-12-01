import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <LogoMark className="mx-auto size-14" />
        <div className="eyebrow mt-10">404</div>
        <h1 className="mt-3 font-display text-5xl">Nothing here but shade.</h1>
        <p className="mt-4 text-mist">This page does not exist, or it was never meant to be found.</p>
        <Link href="/" className="mt-8 inline-block">
          <Button variant="secondary">Return home</Button>
        </Link>
      </div>
    </main>
  );
}
