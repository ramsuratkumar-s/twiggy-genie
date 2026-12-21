import { defineConfig } from "vitest/config";
import path from "node:path";

// Integration tests talk to a running server over HTTP (default: the dev server).
//   TWIGGY_BASE_URL=http://localhost:8080 bunx vitest run -c vitest.integration.config.ts
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
