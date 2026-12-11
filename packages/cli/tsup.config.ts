import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts", "src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  splitting: false,
  target: "node20",
  platform: "node",
  // Bundle the internal workspace packages so the published CLI is standalone.
  noExternal: [/^@rolltape\//],
  external: [
    "playwright",
    "playwright-core",
    "@napi-rs/canvas",
    "ffmpeg-static",
    "commander",
    "picocolors",
    "@modelcontextprotocol/sdk",
    "zod",
  ],
});
