import type { Metadata, Viewport } from "next";
import { Masthead, Footer, MotionProvider } from "@/components/client/shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Scribe — Bitcoin intelligence", template: "%s · Scribe" },
  description: "Bitcoin writes. Scribe observes. A calm, evidence-first witness to Bitcoin, Runes and Ordinals activity.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f2ec" }, { media: "(prefers-color-scheme: dark)", color: "#151412" }] };

// Applied before paint so the chosen theme never flashes.
const themeScript = `try{var t=localStorage.getItem("scribe-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <MotionProvider>
          <div className="flex min-h-dvh flex-col">
            <Masthead />
            <div className="flex-1">{children}</div>
            <Footer />
          </div>
        </MotionProvider>
      </body>
    </html>
  );
}
