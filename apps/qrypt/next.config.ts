import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["xlayer-pqc"],
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // A dedicated worker takes its CSP from its own script response. This one cuts the
      // cryptography worker, which handles private keys, off from the network entirely.
      // Pages get their CSP from src/middleware.ts.
      ...(process.env.NODE_ENV === "production"
        ? [{ source: "/_next/static/chunks/(.*)", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; script-src 'self'; connect-src 'none'" }] }]
        : []),
    ];
  },
  webpack: (cfg) => {
    cfg.externals.push("pino-pretty", "lokijs", "encoding"); // optional requires inside wagmi's dependency tree
    return cfg;
  },
};
export default config;
