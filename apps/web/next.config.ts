import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Put the (small) page CSS into the HTML so it does not block the first paint with extra requests.
  experimental: { inlineCss: true },
};

export default nextConfig;
