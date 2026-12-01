import type { NextConfig } from "next";

// SHADE never sends key material anywhere, so the CSP only needs to allow the configured RPCs.
const rpcOrigins = [
  process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL ?? "https://rpc.elysium.kinetiq.xyz",
  process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_RPC_URL ?? "https://testnet-rpc.elysium.kinetiq.xyz",
  process.env.NEXT_PUBLIC_LOCAL_RPC_URL,
]
  .filter((u): u is string => !!u)
  .map((u) => new URL(u).origin);

const isDev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts; 'unsafe-eval' only in dev for React Refresh.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${rpcOrigins.join(" ")}${isDev ? " ws: http://localhost:*" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@shade/stealth"],
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default config;
