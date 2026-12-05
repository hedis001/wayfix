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
  {
    rules: {
      // Scrollable areas must be focusable so keyboard users can scroll them (WCAG 2.1.1,
      // axe "scrollable-region-focusable"); we give them role="region" and a label.
      "jsx-a11y/no-noninteractive-tabindex": ["error", { tags: [], roles: ["tabpanel", "region"] }],
    },
  },
  globalIgnores([".next/**", "next-env.d.ts"]),
]);
