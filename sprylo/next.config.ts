import type { NextConfig } from "next";

const headers = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

export default {
  poweredByHeader: false,
  // This app has its own lockfile inside a larger repository.
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
  serverExternalPackages: ["@libsql/client", "libsql", "pg", "sharp"],
  // It used to be its own page.
  redirects: async () => [{ source: "/how-it-works", destination: "/#how-it-works", permanent: false }],
  headers: async () => [{ source: "/:path*", headers }],
} satisfies NextConfig;
