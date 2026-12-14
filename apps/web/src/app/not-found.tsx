import Link from "next/link";
export default function NotFound() {
  return (
    <div className="flex flex-col items-center gap-2 py-24 text-center">
      <div className="text-sm text-faint">404</div>
      <h1 className="text-lg font-semibold">Page not found</h1>
      <Link href="/" className="text-sm text-accent">Back to overview</Link>
    </div>
  );
}
