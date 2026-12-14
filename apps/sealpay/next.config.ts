import type { NextConfig } from "next";

// Envelope keys live in the URL fragment, which browsers never send to servers. These headers
// make sure the page can't leak it either: no referrer, no framing, no third-party scripts.
// Allow a plain-http RPC (a local test validator) only when one is configured explicitly.
const localRpc = [process.env.NEXT_PUBLIC_SOLANA_RPC, process.env.NEXT_PUBLIC_BASE_RPC, process.env.NEXT_PUBLIC_BTC_API]
  .filter((u): u is string => !!u && u.startsWith("http://"))
  .map((u) => ` ${new URL(u).origin}`)
  .join("");

const security = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self' https: wss:" + localRpc,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; "),
  },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: security }];
  },
};
export default config;
