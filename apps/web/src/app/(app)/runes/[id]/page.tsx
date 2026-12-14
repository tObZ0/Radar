import { RuneView } from "@/components/views/rune";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: decodeURIComponent((await params).id) };
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RuneView id={decodeURIComponent((await params).id)} />;
}
