import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@wayfix/shared"],
  poweredByHeader: false,
};

export default nextConfig;
