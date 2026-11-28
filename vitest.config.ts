import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// tsconfigPaths resolves the "@/*" -> "./src/*" alias so tests can import
// from "@/core/..." exactly as the plan's test snippets do.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
