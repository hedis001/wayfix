import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Broken Shop is the benchmark target: from M3 it contains deliberately seeded
// accessibility bugs (see benchmark/manifest.json). When seeding starts, turn the
// jsx-a11y rules off here so lint does not flag the bugs on purpose.
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "next-env.d.ts"]),
]);
