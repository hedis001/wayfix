import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The product must be exemplary for accessibility: use jsx-a11y's strict rule set
  // (the plugin itself is already registered by eslint-config-next).
  { rules: jsxA11y.flatConfigs.strict.rules },
  globalIgnores([".next/**", "next-env.d.ts"]),
]);
