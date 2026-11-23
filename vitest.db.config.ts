import { defineConfig } from "vitest/config";
import path from "node:path";

// Integration tests against a real PostgreSQL database built from
// supabase/migrations (see tests/db/reset.sh). Requires TEST_DATABASE_URL.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  test: {
    include: ["tests/db/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
