// vitest.config.ts
// Test runner config. Resolves the "@/..." path alias to ./src the same way
// tsconfig.json does, without an ESM-only plugin (this project is CommonJS).

import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});
