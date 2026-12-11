import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      { find: "@rolltape/core", replacement: path.resolve("packages/core/src/index.ts") },
      { find: "@rolltape/recorder", replacement: path.resolve("packages/recorder/src/index.ts") },
      { find: "@rolltape/compositor", replacement: path.resolve("packages/compositor/src/index.ts") },
      { find: "@rolltape/encoder", replacement: path.resolve("packages/encoder/src/index.ts") },
      { find: "@rolltape/mcp", replacement: path.resolve("packages/mcp/src/index.ts") },
      { find: /^rolltape$/, replacement: path.resolve("packages/cli/src/index.ts") },
    ],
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
