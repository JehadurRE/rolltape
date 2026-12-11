import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@rolltape/core": path.resolve("packages/core/src/index.ts"),
      "@rolltape/recorder": path.resolve("packages/recorder/src/index.ts"),
      "@rolltape/compositor": path.resolve("packages/compositor/src/index.ts"),
      "@rolltape/encoder": path.resolve("packages/encoder/src/index.ts"),
    },
  },
  test: {
    include: ["packages/**/*.test.ts", "tests/**/*.test.ts"],
    testTimeout: 180_000,
    hookTimeout: 60_000,
    server: {
      deps: {
        external: [/^playwright/, /@napi-rs\/canvas/, /ffmpeg-static/],
      },
    },
  },
});
