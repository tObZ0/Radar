import "@fontsource-variable/schibsted-grotesk/index.css";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/spline-sans-mono/400.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import { Shell } from "@/components/shell";
import { APP_NAME } from "@/lib/brand";
import { getConfig } from "@/server/config";

// Network settings are read from the environment at request time, not baked in at build.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: `${APP_NAME}: post-quantum token launches on X Layer`, template: `%s | ${APP_NAME}` },
  description: "Launch a fixed-supply token on X Layer. Every launch needs a single-use ML-DSA-65 permit, verified against the exact launch terms.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0d0a2e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body>
      <Providers config={getConfig()} walletConnectId={process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || null}><Shell>{children}</Shell></Providers>
    </body></html>
  );
}
