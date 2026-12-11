import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  splitting: false,
  target: "node20",
  platform: "node",
  noExternal: [/^@rolltape\//],
  external: ["rolltape", "playwright", "playwright-core", "@napi-rs/canvas", "ffmpeg-static"],
});
