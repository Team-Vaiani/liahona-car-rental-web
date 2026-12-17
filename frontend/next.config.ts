import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // 90 is for the full-width hero backdrops, where 75 shows visible blocking in skies and water.
    qualities: [75, 90],
  },
};

export default nextConfig;
