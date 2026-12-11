import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.VERDIA_STANDALONE === "1" ? "standalone" : undefined,
  experimental: {
    serverActions: { bodySizeLimit: "11mb" },
  },
};

export default nextConfig;
