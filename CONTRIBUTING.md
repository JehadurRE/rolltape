# Contributing

rolltape is a TypeScript monorepo. Node 20 or newer and [pnpm](https://pnpm.io) are required. A Chrome or Chromium binary and `ffmpeg` are required to render; the repo depends on Playwright and `ffmpeg-static`, and it will also use a system Chrome or ffmpeg when those are present.

```bash
pnpm install
pnpm --filter @rolltape/recorder exec playwright install chromium
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` covers the `.tape` parser, camera and cursor math, privacy masking, the recording cache, the CLI, and an end-to-end render of a local HTML fixture.

The README hero is generated, not drawn by hand:

```bash
pnpm build
pnpm hero
```

That runs `examples/hero.tape` against `examples/showcase-app/` and writes `docs/assets/hero.gif` and `docs/assets/hero.png`.

## Layout

| Package | What it does |
| --- | --- |
| `@rolltape/core` | Lexer, parser, validator, variant matrix |
| `@rolltape/recorder` | Playwright capture, masking, cache, `record` codegen, `--serve` |
| `@rolltape/compositor` | Cursor, zoom, window chrome, captions, 9:16 cut |
| `@rolltape/encoder` | MP4, WebM, GIF, animated WebP, PNG poster |
| `@rolltape/mcp` | Stdio MCP server used by `rolltape mcp` |
| `@rolltape/action` | GitHub Action that renders tapes and updates the pull request comment |
| `rolltape` | The `rolltape` command. Its build bundles the other `@rolltape/*` packages. |

Open a pull request against `main` on [github.com/JehadurRE/rolltape](https://github.com/JehadurRE/rolltape). Keep changes focused, and add or update a test when you change parsing, timing, masking, or encoding.
