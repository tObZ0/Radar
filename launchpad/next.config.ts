import type { NextConfig } from "next";

const config: NextConfig = {
  // This folder is self-contained inside a larger repository.
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  outputFileTracingIncludes: { "/api/**": ["./deployments/*.json"] },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "x-content-type-options", value: "nosniff" }, { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
      { key: "x-frame-options", value: "DENY" }, { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=()" },
    ] }];
  },
};
export default config;
