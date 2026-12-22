import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@radar/core", "@radar/chains", "@radar/db", "@radar/runes"],
  serverExternalPackages: ["@prisma/client", "pino", "ioredis"],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  webpack: (cfg) => {
    // wagmi connectors optionally import these; not needed in the browser bundle
    cfg.externals.push("pino-pretty", "lokijs", "encoding");
    return cfg;
  },
};
export default config;
