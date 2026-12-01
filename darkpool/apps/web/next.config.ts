import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
];

const config: NextConfig = {
  // Static export: every page is client-rendered against the chain and the API, so no server is needed.
  // Security headers for the static host live in vercel.json.
  output: process.env.STATIC_EXPORT === "1" ? "export" : undefined,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@darkpool/chain", "@darkpool/crypto", "@darkpool/sdk"],
  ...(process.env.STATIC_EXPORT === "1" ? {} : { async headers() { return [{ source: "/(.*)", headers: securityHeaders }]; } }),
  webpack: (cfg) => {
    cfg.externals.push("pino-pretty", "lokijs", "encoding");
    return cfg;
  },
};
export default config;
