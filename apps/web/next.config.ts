import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// One .env at the repository root serves every app; Next only looks in its own folder.
// Variables already set (e.g. by Docker Compose) win over the file.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: [
    "@wayfix/db",
    "@wayfix/issues",
    "@wayfix/scanner",
    "@wayfix/shared",
    "@wayfix/storage",
  ],
  // BullMQ loads its Lua scripts from disk at runtime, so it must not be bundled.
  serverExternalPackages: ["bullmq"],
  poweredByHeader: false,
};

export default nextConfig;
