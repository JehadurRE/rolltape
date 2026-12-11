# rolltape

**VHS for web apps.** Write a 10-line `.tape`, get a Screen Studio-style product demo, and re-render it whenever the UI changes.

<p align="center">
  <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/docs/assets/hero.gif" alt="rolltape hero: a polished demo of a dashboard, with a smooth cursor, click zoom, and a caption" width="820" />
</p>

The GIF above is not a screen recording. It is the output of this file, [`examples/hero.tape`](examples/hero.tape):

```tape
Output docs/assets/hero.gif docs/assets/hero.png
Set Width 1040
Set Height 640
Set Fps 12
Set WindowFrame macos
Goto http://127.0.0.1:4173
Click "New project"
Type "#project-name" "Acme launch" 30ms
Zoom "#chart" 1.5 1s
Caption "Charts update live" 2s
```

Poster frame: [`docs/assets/hero.png`](https://github.com/JehadurRE/rolltape/blob/main/docs/assets/hero.png).

## Quick start

```bash
npm install -D rolltape
npx rolltape init
npx rolltape demo.tape --serve "npm run dev"
```

`init` writes a starter `demo.tape`. `--serve` starts your dev server, waits until the tape's `Goto` URL answers, records, then tears the server down.

You need Node 20+, a Chrome/Chromium binary (Playwright's Chromium or a system Chrome), and `ffmpeg` (`ffmpeg-static` is bundled).

`npx rolltape` installs this package on its own. The published build inlines the tape parser, recorder, compositor, and encoder. `playwright`, `@napi-rs/canvas`, and `ffmpeg-static` stay external dependencies, so there is no `@rolltape` npm scope to install.

## What you get

- A readable, diff-friendly `.tape` DSL: `Output`, `Set`, `Goto`, `Click`, `Type`, `Key`, `Hover`, `Scroll`, `Wait`, `Sleep`, `Zoom`, `Caption`, `Mask`, `Screenshot`, and `Variant`.
- A deterministic Playwright capture. The real cursor is never recorded. Timing lives on a virtual clock, so styling changes do not require another browser run.
- Post-production: a cubic-bezier cursor, click ripples, click-following auto-zoom, macOS or browser window chrome, gradient or solid backgrounds, lower-third captions, and an optional 9:16 cut (`Set Social true`).
- MP4 (H.264, `yuv420p`), WebM, a two-pass palette GIF that shrinks itself to `MaxGifSize`, animated WebP, and a PNG poster.
- Privacy masking. Password fields, email addresses, and common API-key shapes (`sk-…`, `ghp_…`, `AIza…`, and others) are redacted before a frame is written. `Mask "[data-private]"` adds your own selectors.
- A variant matrix. `Variant theme=light,dark locale=en,bn` renders every combination from one tape. See [Light, dark, and locales](#light-dark-and-locales).
- A GitHub Action that re-renders tapes on a pull request and updates one comment when the pixels change.
- `rolltape mcp`, plus [`skills/rolltape/SKILL.md`](skills/rolltape/SKILL.md) for Cursor, Claude Code, and Codex.
- `rolltape record <url> -o demo.tape` turns a browsing session into a tape. Selectors prefer visible text, then role, then `data-testid`, then CSS.
- A content-hash cache (`.rolltape/cache`). Changing the background, frame, cursor, zoom, or captions re-composites from the cached frames.

## Commands

```bash
rolltape demo.tape --serve "npm run dev" --out dist/media --format gif,mp4,png
rolltape check demo.tape
rolltape init
rolltape record http://localhost:3000 -o demo.tape
rolltape mcp
```

| Flag | Meaning |
| --- | --- |
| `--serve "<cmd>"` | Start a command, wait for the tape URL, record, then stop it |
| `--out <dir>` | Write outputs into this directory |
| `--format <list>` | Replace outputs, for example `gif,mp4,png` |
| `--no-cache` | Record again even if the raw capture is cached |
| `--variant theme=dark` | Render one cell of a matrix |
| `--verbose` | Print each action |

`rolltape check` validates syntax and option values and prints errors with a line, a column, and a caret.

## A slightly longer tape

```tape
Output launch.gif launch.mp4 launch.png

Set Viewport 1280x800
Set Theme both
Set Background linear-gradient(145deg, #070b16, #2a1030)
Set Padding 72
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom true
Set ZoomScale 1.5
Set MaxGifSize 4MB
Set CaptionStyle lower-third

Goto http://localhost:3000
Wait "Dashboard"
Click "New project"
Type "#name" "Acme launch" 40ms
Zoom "#chart" 1.6 1.2s
Caption "Charts update live" 2s
Mask "[data-private]"
Sleep 500ms
```

`Set Theme both` is a matrix of light and dark. Outputs become `launch-light.gif` and `launch-dark.gif`. `Variant locale=en,bn` multiplies that again, and each `Goto` receives the active values as `rt.theme` and `rt.locale` query parameters so the page can localize itself.

## GitHub Action

`uses: JehadurRE/rolltape@v0` renders tapes in CI, uploads them as the `rolltape` artifact, and writes `rolltape-manifest.json` with each file's size, sha256, frame count, and diff. On a pull request it posts one comment, then edits that same comment on later runs. The comment starts with `<!-- rolltape-pr-comment -->`. When a demo changes past `threshold` (default `0.001`, 0.1% of pixels), the comment includes a before/after table. PNG baselines are compared with pixelmatch. GIF and video baselines are compared by hash.

```yaml
name: Demos
on:
  pull_request:
permissions:
  contents: read
  pull-requests: write
jobs:
  rolltape:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: JehadurRE/rolltape@v0
        with:
          tapes: |
            examples/hero.tape
          serve: node examples/showcase-app/server.mjs
```

`baseline` can point at a directory of previous renders. When it is empty, the action diffs against the same path on the pull request's base branch.

## MCP server

`rolltape mcp` starts a stdio MCP server for Cursor, Claude Code, and Codex. The same server is `@rolltape/mcp`.

| Tool | What it does |
| --- | --- |
| `rolltape_check` | Validate inline tape text or a file. Diagnostics include the line, column, and caret. |
| `rolltape_init` | Write a tape for a URL and a goal. Quote labels in the goal: `click "New project"`. |
| `rolltape_render` | Render a tape and return paths, byte sizes, frames, fps, and duration. |
| `rolltape_list_directives` | Return the `.tape` DSL so the first script parses. |

```bash
rolltape mcp
```

Point the MCP client at that command. Check a tape before rendering it. An invalid script comes back as diagnostics, not a transport failure.

## Agent skill

[`skills/rolltape/SKILL.md`](skills/rolltape/SKILL.md) is the drop-in skill for Cursor, Claude Code, and Codex. Copy `skills/rolltape` into the tool's skills directory. It tells the agent to read the directive list, init a tape, check it, then render.

## Light, dark, and locales

[`examples/variants/launch.tape`](examples/variants/launch.tape) renders four demos from one tape: light/dark × English/Bangla.

```tape
Variant theme=light,dark locale=en,bn
Goto http://127.0.0.1:4174
```

The sample page reads `rt.theme` and `rt.locale`. Selectors stay on ids (`#new-project`, `#project-name`) so the Bangla labels do not break the tape. Output names look like `launch-light-en.gif` and `launch-dark-bn.gif`.

```bash
node examples/variants/server.mjs
rolltape examples/variants/launch.tape
```

## How it compares

| | rolltape | VHS | Screen Studio | Arcade / Supademo | Playwright video |
| --- | --- | --- | --- | --- | --- |
| Target | Web apps | Terminals | Any window | Hosted product demos | Whatever the script drives |
| Authoring | `.tape` in git | `.tape` in git | Manual recording | Browser editor | Test code |
| Cursor, zoom, chrome | Composited | Terminal chrome | Yes | Yes | No |
| Re-render in CI | Yes | Yes | No | Their cloud | You assemble it |
| Privacy masking | Automatic plus selectors | No | Manual | Manual | You build it |
| Light/dark and locales | One tape, many renders | No | No | Separate recordings | Separate scripts |
| Runs locally | Yes | Yes | macOS app | Account required | Yes |

## How a render works

```text
.tape → AST → recorder (PNG states + timeline JSON)
            → compositor (camera, cursor, chrome, captions)
            → encoder (mp4 / webm / gif / webp / png)
```

The cache key is the viewport, locale, color scheme, mask selectors, and the actions that change the page. Captions, sleep, zoom amount, background, padding, window chrome, and cursor style are applied later, so editing them is a composite, not a new browser session.

`examples/showcase-app/` is the small local app behind the hero GIF. `examples/fixture/` is the page the test suite renders.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
pnpm install
pnpm --filter @rolltape/recorder exec playwright install chromium
pnpm test
pnpm hero
```

MIT © [Md. Jehadur Rahman Emran](https://github.com/JehadurRE)
