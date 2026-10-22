import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname) },
  },
  test: {
    include: ["tests/**/*.test.ts", "lib/**/*.test.ts"],
    // Database tests share one throwaway database and run in order.
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
