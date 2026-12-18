import { SectionTabs } from "@/components/client/shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs group="explore" />
      {children}
    </>
  );
}
