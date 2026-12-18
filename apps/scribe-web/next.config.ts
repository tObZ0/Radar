import type { NextConfig } from "next";
import path from "node:path";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@scribe/core", "@scribe/db"],
  serverExternalPackages: ["@prisma/client", "ioredis", "@anthropic-ai/sdk"],
  poweredByHeader: false,
  // Monorepo: trace from the repo root and ship the Prisma query engine of the generated client.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/**": ["./generated/client/*.node", "./generated/client/schema.prisma", "../../packages/scribe-db/generated/client/*.node", "../../packages/scribe-db/generated/client/schema.prisma"],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};
export default config;
