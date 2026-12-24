import type { NextConfig } from "next";

// STATIC_EXPORT=1 builds plain static files (for GitHub Pages); BASE_PATH serves them under a sub-path such as /Radar.
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.BASE_PATH || undefined;

async function headers() {
  return [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ];
}

const config: NextConfig = {
  transpilePackages: ["@stockpot/abi"],
  // headers are not available in a static export; the static host serves its own
  ...(staticExport ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true }, basePath } : { headers }),
};
export default config;
