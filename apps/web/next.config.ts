import path from "node:path";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@radar/core", "@radar/chains", "@radar/db"],
  serverExternalPackages: ["@prisma/client", "pino", "ioredis"],
  // pnpm hides Prisma's native engine from file tracing, so serverless bundles need it named explicitly.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: { "/api/**": ["../../node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client/*.node"] },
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
