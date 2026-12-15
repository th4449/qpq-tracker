// eslint.config.mjs
// ESLint flat config. The same two rule sets the old .eslintrc.json
// extended: Next.js with Core Web Vitals, and typescript-eslint.

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-config-next 16 turns on the React Compiler rules. They flag
    // patterns in components written before the rules existed, mostly the
    // D3 graphs, which read a ref while rendering to place a tooltip. The
    // components work, so these report as warnings until each is reviewed.
    rules: {
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
