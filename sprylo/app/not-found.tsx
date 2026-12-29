import Link from "next/link";
import type { Metadata } from "next";
import { HostAvatar } from "@/components/sprite";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-5 px-6 py-24 text-center">
      <HostAvatar className="size-24 rounded-3xl" />
      <h1 className="text-3xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
      <p className="text-body">The link may be mistyped, or the token was removed.</p>
      <Link href="/explore" className="btn btn-dark px-5 py-3">Explore launches</Link>
    </div>
  );
}
