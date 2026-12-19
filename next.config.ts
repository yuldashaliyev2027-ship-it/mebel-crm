import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Zavod portalida telefondan rasm yuklanadi (standart cheklov 1 MB)
    serverActions: { bodySizeLimit: "11mb" },
  },
};

export default nextConfig;
