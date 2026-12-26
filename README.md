# rolltape

<p align="center">
  <a href="https://www.npmjs.com/package/rolltape"><img src="https://img.shields.io/npm/v/rolltape" alt="npm version" /></a>
  <a href="https://github.com/JehadurRE/rolltape/actions/workflows/ci.yml"><img src="https://github.com/JehadurRE/rolltape/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node 20 or newer" />
</p>

<p align="center">
  <strong>VHS for web apps.</strong><br />
  Write a short <code>.tape</code>, get a product demo, and re-render it when the UI changes.
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/hero-demo.gif" alt="rolltape hero: cursor glides to New release, a click ripple, the name Solstice is typed, the chart is highlighted, then a modest zoom and the caption The chart follows the name" width="820" />
</p>

<p align="center">
  The GIF is the output of <a href="examples/showcase/hero.tape"><code>examples/showcase/hero.tape</code></a>.
  Poster frame: <a href="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/hero-demo.png"><code>assets/hero-demo.png</code></a>.
</p>

```tape
Output assets/hero-demo.gif assets/hero-demo.png

Set Viewport 1104x680
Set Fps 15
Set Theme dark
Set Padding 48
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom false
Set Scale 2
Set Background linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)

Goto http://127.0.0.1:4173
Hover "#new-project"
Click "#new-project"
Type "#project-name" "Solstice" 46ms
Highlight "#chart" 1s
Zoom "#stage" 1.16 1s
Caption "The chart follows the name" 2.15s
```

The real cursor is never recorded. Timing lives on a virtual clock, so a new background, caption, highlight, or zoom re-composites from cached frames. Capture is retina by default (`Set Scale 2`); `Set Scale 1` writes CSS-pixel output and `Set Scale 3` goes denser still.

## Quick start

```bash
npm install -D rolltape
npx rolltape init
npx rolltape demo.tape --serve "npm run dev"
```

`init` writes `demo.tape`. `--serve` starts your dev server, waits until the tape's `Goto` URL answers, records, then stops the server.

You need Node 20 or newer and a Chrome or Chromium binary. Playwright's Chromium works (`pnpm exec playwright install chromium`). `ffmpeg` is bundled through `ffmpeg-static`.

`npx rolltape` installs this package on its own. The published build inlines the tape parser, recorder, compositor, and encoder. `playwright`, `@napi-rs/canvas`, and `ffmpeg-static` stay external dependencies.

## Used by

rolltape is dogfooded on its author's own projects first — their README demos are rendered from `.tape` files in those repos:

- [banglafix](https://github.com/JehadurRE/banglafix)
- [Bijoy2Unicode](https://github.com/JehadurRE/Bijoy2Unicode)
- [syloti-nagri-bangla-translator](https://github.com/JehadurRE/syloti-nagri-bangla-translator)
- [relaywire](https://github.com/JehadurRE/relaywire)

Using rolltape in your project? Open a pull request adding it here, ideally with the tape that renders your demo.

## Before and after

The same Vellum screen, after the name is typed. The left image is the raw Playwright viewport. The right image is the rolltape frame: gradient backdrop, macOS window chrome, cursor, zoom, and caption.

| Raw viewport | rolltape frame |
| --- | --- |
| <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/before-raw.png" alt="Raw Playwright viewport of the Vellum release ledger after typing Solstice" width="420" /> | <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/after-rolltape.png" alt="The same Vellum state composited by rolltape, with macOS chrome, cursor, zoom, and caption" width="420" /> |

## Light, dark, and locales

[`examples/variants/launch.tape`](examples/variants/launch.tape) renders four posters from one tape: light/dark × English/Bangla. The page reads `rt.theme` and `rt.locale` from the `Goto` URL. Selectors stay on ids, so the Bangla labels do not change the tape. Bengali text uses Noto Serif Bengali and Noto Sans Bengali, shipped with the example.

| Light · English | Dark · English |
| --- | --- |
| <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/variants/light-en.png" alt="Light English variant: Ship the launch, with the caption clear of the metrics" width="400" /> | <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/variants/dark-en.png" alt="Dark English variant of the same tape" width="400" /> |
| Light · বাংলা | Dark · বাংলা |
| <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/variants/light-bn.png" alt="Light Bengali variant with Noto Bengali text and digits" width="400" /> | <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/variants/dark-bn.png" alt="Dark Bengali variant with Noto Bengali text and digits" width="400" /> |

```tape
Variant theme=light,dark locale=en,bn
Goto http://127.0.0.1:4174
```

rolltape suffixes each output, so this tape writes `launch-light-en.png`, `launch-dark-en.png`, `launch-light-bn.png`, and `launch-dark-bn.png`. The gallery above is those four posters.

```bash
node examples/variants/server.mjs
rolltape examples/variants/launch.tape
```

## GitHub Action

`uses: JehadurRE/rolltape@v0` renders tapes in CI, uploads them, and writes `rolltape-manifest.json`. On a pull request it posts one comment, then edits that same comment on later runs. The comment starts with `<!-- rolltape-pr-comment -->`.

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
            examples/showcase/hero.tape
          serve: node examples/showcase/server.mjs
```

<p align="center">
  <img src="https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/pr-comment-preview.png" alt="Pull request comment preview: a rolltape comment with a changed GIF, an added PNG, and a before column" width="720" />
</p>

The picture is a rolltape render of [`examples/showcase/comment.html`](examples/showcase/comment.html). The sizes and the 7.2s duration are the hero file. GIF rows report `bytes changed` because only PNG baselines are compared pixel by pixel. PNG baselines use pixelmatch. A ratio above `threshold` (default `0.001`, 0.1% of pixels) counts as a visual change. GIF, WebM, WebP, and MP4 baselines are compared by hash.

### Committing renders back (opt-in)

By default the action only uploads an artifact and comments. With `commit: true`, a **push to `main`, `release`, or `release/*`** also copies each changed render onto the path its tape declared in `Output` and commits exactly those files:

```yaml
name: Demos
on:
  push:
    branches: [main, "release/**"]
permissions:
  contents: write
jobs:
  rolltape:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: JehadurRE/rolltape@v0
        with:
          tapes: |
            examples/showcase/hero.tape
          serve: node examples/showcase/server.mjs
          commit: true
```

This needs `contents: write` and a checkout that keeps its credentials (the `actions/checkout` default; do not set `persist-credentials: false`). Pull request runs never copy or commit, unchanged renders produce no commit, and the push is a plain `git push origin HEAD:<branch>` — never a force-push, so a branch that moved since checkout fails the step instead of being rewritten. The commit message defaults to `chore: update rolltape renders [skip ci]` so the render commit does not retrigger the workflow; override it with `commit-message`. The manifest gains a `commit` object (`eligible`, `branch`, `files`, `committed`, `sha`) when the input is on.

The before column embeds the baseline when that file is a GIF, PNG, WebP, or JPEG. The after column is the diff, the size, and the duration. New files are in the artifact.

### Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `tapes` | `**/*.tape` | Tape paths or globs, one pattern per line. Lines starting with `#` are skipped. |
| `serve` | empty | Command that starts the app, for example `npm run dev`. |
| `out-dir` | `rolltape-out` | Directory for rendered files, relative to the workspace. |
| `token` | `${{ github.token }}` | Token used to read the pull request and post the comment. Needs `pull-requests: write`. |
| `comment` | `true` | Post or update the comment marked `<!-- rolltape-pr-comment -->`. |
| `upload` | `true` | Upload rendered files, including `rolltape-manifest.json`, as a workflow artifact. |
| `artifact-name` | `rolltape` | Name of the uploaded artifact. |
| `threshold` | `0.001` | Changed-pixel ratio, from 0 to 1, that counts as a visual change. |
| `baseline` | empty | Directory of previous renders to diff against. Empty compares each output with the same path on the pull request's base branch. |
| `commit` | `false` | Copy changed renders to their declared `Output` paths and commit them. Only on push to `main`, `release`, or `release/*`; never force-pushes. Needs `contents: write`. |
| `commit-message` | `chore: update rolltape renders [skip ci]` | Message for the render commit. |
| `install` | `true` | Install and build rolltape from this action before rendering. Set `false` when the job already did that. |

### Results

The action does not declare step outputs. A run leaves three things:

- Rendered files in `out-dir`, plus `rolltape-manifest.json` in that directory.
- The `rolltape` artifact, kept for 14 days, when `upload` is true.
- One pull request comment when `comment` is true and the event is a pull request. Later runs edit that comment.

`rolltape-manifest.json` has `version`, `sha`, `threshold`, `tapes`, `failures`, and `outputs`. Each output records `tape`, `file`, `format`, `bytes`, `sha256`, and `diff` (`status`, `ratio`, `method`, and pixel counts when the comparison was pixel-based). When the render reports them, it also records `frames`, `fps`, `width`, `height`, `durationMs`, and `variant`.

## MCP and the agent skill

`rolltape mcp` starts a stdio MCP server for Cursor, Claude Code, and Codex. The same server is the private package `@rolltape/mcp`. An invalid tape comes back as diagnostics with a line, a column, and a caret. It is not a transport failure.

| Tool | What it does |
| --- | --- |
| `rolltape_list_directives` | Return the `.tape` DSL: commands, `Set` keys, defaults, and an example. |
| `rolltape_init` | Write a tape for a URL and a goal. Quote labels: `click "New release"`. `matrix` accepts `theme=light,dark locale=en,bn`. |
| `rolltape_check` | Validate inline tape text or a file. |
| `rolltape_render` | Render a tape and return paths, byte sizes, frames, fps, dimensions, and duration. |

Check a tape before rendering it. `rolltape_render` launches a browser and ffmpeg.

**Cursor.** `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "rolltape": {
      "command": "npx",
      "args": ["-y", "rolltape", "mcp"]
    }
  }
}
```

**Claude Code.** The same JSON in `.mcp.json`, or `claude mcp add rolltape -- npx -y rolltape mcp`.

**Codex.** `~/.codex/config.toml`, or `codex mcp add rolltape -- npx -y rolltape mcp`:

```toml
[mcp_servers.rolltape]
command = "npx"
args = ["-y", "rolltape", "mcp"]
```

[`skills/rolltape/SKILL.md`](skills/rolltape/SKILL.md) tells an agent to list directives, init a tape, check it, then render. Copy the `skills/rolltape` directory to:

| Tool | Directory |
| --- | --- |
| Cursor | `.cursor/skills/rolltape/` or `~/.cursor/skills/rolltape/` |
| Claude Code | `.claude/skills/rolltape/` or `~/.claude/skills/rolltape/` |
| Codex | `.agents/skills/rolltape/` or `~/.agents/skills/rolltape/` |

## How a render works

```mermaid
flowchart LR
  tape[".tape file"] --> parser["Parser and validator"]
  parser --> recorder["Playwright recorder"]
  recorder --> cache["Raw PNG states and timeline"]
  cache --> compositor["Compositor"]
  compositor --> encoder["Encoder"]
  encoder --> files["GIF, MP4, WebM, WebP, PNG"]
```

The recorder captures the page without a cursor. The compositor draws the backdrop, window chrome, cubic-bezier cursor, click ripples, zoom, captions, and the optional `made with rolltape` mark. The encoder writes the files.

The cache key is the viewport, `Scale`, locale, color scheme, mask selectors, and the actions that change the page (including `Drag` endpoints and the `Highlight` target). `Caption`, `Sleep`, zoom amount, highlight duration, `Background`, `Padding`, `WindowFrame`, and `Cursor` are applied in the composite. Editing them does not require a new browser run when `.rolltape/cache` is warm.

## Tape reference

Commands and `Set` keys are case-sensitive. `click` is rejected; the message suggests `Click`. A line starting with `#` is a comment. A `#` inside a token, such as `#submit` or `#070b16`, is not a comment. Quote text that contains spaces.

A tape needs one `Goto` with an `http`, `https`, or `file` URL, and it must stay under 120 seconds. With no `Output` line, rolltape writes `rolltape.gif` and `rolltape.png`.

Targets are visible text, a CSS selector (`#id`, `.class`, `[attr]`), `role=button[name="Save"]`, or `testid=submit`. Durations look like `500ms` or `1.5s`.

### Commands

| Command | Syntax | What it does |
| --- | --- | --- |
| `Output` | `Output <file> [file...]` | Files to write. The extension picks the format: `.gif`, `.mp4`, `.webm`, `.webp`, `.png`. |
| `Set` | `Set <Key> <value>` | Set one option. Keys are below. |
| `Goto` | `Goto <url>` | Open an `http`, `https`, or `file` URL. Required. |
| `Click` | `Click <target>` | Click a target. Draws a ripple on the synthetic cursor. |
| `Type` | `Type [target] <text> [delay]` | Type into the focused element, or into a target. Delay is per character, default `30ms`, range `0ms`–`2000ms`. |
| `Key` | `Key <key>` | Press a key or chord. `Cmd` and `Meta` become `Meta`. `Key Enter`, `Key Control+K`. |
| `Press` | `Press <key>` | Alias of `Key`. |
| `Hover` | `Hover <target>` | Move the pointer onto a target. |
| `Scroll` | `Scroll [target] <up\|down\|left\|right> <pixels>` | Scroll the page, or a target, by 1–20000 pixels. |
| `Wait` | `Wait <target>`, `Wait "text"`, `Wait text="Ready"`, or `Wait 1s` | Wait until text or a selector is visible, or wait a duration. Timeout default is 15s, maximum 120s. |
| `Sleep` | `Sleep <duration>` | Hold the last frame. Maximum 30s. |
| `Zoom` | `Zoom <target> <scale> [duration]` | Move the camera onto a target. Scale is 1–4. Default duration is 1s. |
| `Highlight` | `Highlight <target> [duration]` | Spotlight a target: cursor glides to it, the page dims around it, and a glowing outline holds. Default duration is 1.6s, maximum 30s. |
| `Drag` | `Drag <from> <to> [duration]` | Press on one target, drag to another, release — sliders, sortable lists, pointer-based drags. Default duration is 900ms, range 100ms–30s. Both targets should share a viewport. |
| `Caption` | `Caption <text> [duration]` | Draw a caption. Default duration is 2s. Maximum 30s. |
| `Mask` | `Mask <selector>` | Redact a CSS selector, on top of the automatic masks. |
| `Screenshot` | `Screenshot [file]` | Write a PNG of the current composited frame. The last `Screenshot` also chooses the poster used by an `Output` `.png`. With no `Screenshot`, the poster is the frame at 72% of the duration. |
| `Variant` | `Variant <name=a,b> [name=a,b...]` | Render every combination. Each `Goto` receives `rt.<name>` query parameters. Output names gain a suffix such as `launch-dark-bn.png`. |

`theme` values are `light` and `dark`. `locale` is a BCP 47 tag such as `en` or `bn`. `Set Theme both` is the same theme axis as `Variant theme=light,dark`.

### Settings

| Key | Values | Default | |
| --- | --- | --- | --- |
| `Viewport` | `<width>x<height>` | `1280x800` | Set width and height together. |
| `Width` | 200–3840 | `1280` | Viewport width in pixels. |
| `Height` | 200–2160 | `800` | Viewport height in pixels. |
| `Fps` | 1–60 | `24` | Frames per second. GIF output is capped at 15 fps and 1200px wide. |
| `Theme` | `light`, `dark`, `both` | `dark` | Page color scheme. `both` renders light and dark. |
| `ColorScheme` | `light`, `dark`, `no-preference` | from `Theme` | `prefers-color-scheme`, when you need to override `Theme`. |
| `Locale` | BCP 47 tag | `en-US` | Browser locale passed to Playwright. `en` is sent as `en-US`, `bn` as `bn-BD`. |
| `Background` | color or `linear-gradient()` | theme backdrop | Padding behind the window. See the two presets below. |
| `Padding` | 0–400 | `72` | Pixels of backdrop around the window. |
| `WindowFrame` | `macos`, `browser`, `none` | `macos` | Chrome drawn around the page. `mac` and `osx` mean `macos`. `chrome` means `browser`. |
| `Cursor` | `smooth`, `none` | `smooth` | Synthetic cursor. `off` and `hidden` mean `none`. |
| `AutoZoom` | `true`, `false` | `true` | Zoom toward clicks and typing. |
| `ZoomScale` | 1–4 | `1.5` | How far auto-zoom pushes in. |
| `Scale` | `1`, `2`, `3` | `2` | Capture density (`deviceScaleFactor`). Outputs are `Scale` times the CSS size; GIFs still cap at 1200px wide and fit `MaxGifSize`. `1` restores CSS-pixel output. |
| `CaptionStyle` | `lower-third`, `subtitle`, `minimal` | `lower-third` | Caption treatment. |
| `MaxGifSize` | 50KB–50MB | `4MB` | The GIF encoder lowers fps, then width, until the file fits or it reaches 8 fps and 480px. |
| `Social` | `true`, `false` | `false` | Also write a 720×1280 MP4, reframed along the camera path. `demo.gif` produces `demo-9x16.mp4`. |
| `Watermark` | `true`, `false` | `true` | Draw the small `made with rolltape` mark. |

Booleans also accept `on`, `off`, `yes`, `no`, `1`, and `0`.

When `Background` is omitted, the theme supplies a backdrop:

| Theme | Preset |
| --- | --- |
| dark | `linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)` |
| light | `linear-gradient(145deg, #f8fafc 0%, #e7eef8 50%, #f3e8ff 100%)` |

A custom background is one of `black`, `white`, `transparent`, `red`, `blue`, `green`, `gray`, `grey`, `orange`, `purple`, `pink`, `teal`, `navy`, `silver`, `maroon`, `olive`, `lime`, `aqua`, `fuchsia`, `yellow`, `cyan`, `magenta`, a `#rgb` / `#rgba` / `#rrggbb` / `#rrggbbaa` color, `rgb()` / `rgba()` / `hsl()` / `hsla()`, or `linear-gradient()`.

### Privacy masks

Before each frame is written, rolltape redacts `input[type="password"]`, `input[type="email"]`, and inputs whose autocomplete mentions `password`. It also redacts text matching an email address or a common API-key shape: `sk-…`, `ghp_` / `gho_` / `ghu_` / `ghs_` / `ghr_`, `github_pat_…`, `AIza…`, `xox…`, `AKIA…`, `glpat-…`, Stripe `sk_` / `rk_` / `pk_` keys, and `npm_…`. `Mask "[data-private]"` adds your own selectors.

## CLI

```bash
rolltape demo.tape --serve "npm run dev" --out dist/media --format gif,mp4,png
rolltape demo.tape --serve "npm run dev" --watch
rolltape check demo.tape
rolltape init
rolltape record http://localhost:3000 -o demo.tape
rolltape mcp
```

`rolltape <file>` is the default command. It renders GIF, MP4, WebM, WebP, and PNG, whichever the tape's `Output` lines name.

| Flag | Meaning |
| --- | --- |
| `--serve <cmd>` | Start a command, wait for the tape URL, record, then stop it. |
| `--out <dir>` | Write outputs into this directory. |
| `--format <list>` | Replace outputs, for example `gif,mp4,png`. |
| `--no-cache` | Record again even if the raw capture is cached. |
| `--variant <pair...>` | Render one cell of a matrix, for example `--variant theme=dark locale=bn`. |
| `--verbose` | Print each capture and composite step. |
| `--watch` | Render, then re-render whenever the tape file changes. Serves a preview of the latest outputs that reloads itself after each render. A broken edit prints the error and keeps watching. Ctrl+C stops. |
| `--watch-port <port>` | Preview port for `--watch`. Default `4317`; `0` picks a free port. |

| Command | Flags |
| --- | --- |
| `rolltape check <file>` | Validate syntax and option values. Errors include a line, a column, and a caret. |
| `rolltape init` | `-o, --out <file>` writes the tape (default `demo.tape`). `-f, --force` overwrites it. |
| `rolltape record <url>` | `-o, --out <file>` is required. `--headless` hides the browser. `--width` and `--height` default to 1280 and 800. The URL must be `http`, `https`, or `file`. |
| `rolltape mcp` | Start the stdio MCP server. No flags. |
| `--help`, `--version` | Usage, and the current version. |

With `--watch`, the preview at `http://127.0.0.1:4317/` shows every output of the latest render (GIF/PNG/WebP as images, MP4/WebM as looping video) and refreshes when a re-render lands. `--serve` still applies: the dev server is started for each render and stopped after it.

`record` turns a browsing session into a tape. Selectors prefer visible text, then role, then `data-testid`, then CSS. Close the browser window when you are done.

## How it compares

rolltape records a web page. It does not record native windows or audio.

| | rolltape | Screen Studio | Playwright video | Charm VHS |
| --- | --- | --- | --- | --- |
| Target | Web pages | Any window on macOS | The browser session a script drives | Terminals |
| Authoring | A `.tape` file in git | Record, then edit the timeline | Test code | A `.tape` file in git |
| Cursor, zoom, chrome | Composited after capture | Yes, in the editor | The browser's own picture | Terminal chrome |
| Light, dark, locales | One tape, many renders | A recording each | A script each | No |
| Privacy masking | Automatic, plus `Mask` | Manual | You build it | No |
| Re-render in CI | The GitHub Action | Record again | Run the test again | `vhs` in CI |
| Runs locally | Node 20+ | macOS app | Node | Yes |
| Outputs | GIF, MP4, WebM, WebP, PNG | Exported video | WebM, unless you configure another format | GIF, MP4, WebM |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The pictures in this README are rendered by rolltape from [`examples/showcase/`](examples/showcase/) and [`examples/variants/launch.tape`](examples/variants/launch.tape).

```bash
pnpm install
pnpm --filter @rolltape/recorder exec playwright install chromium
pnpm typecheck
pnpm build
pnpm test
pnpm hero
```

MIT © [Md. Jehadur Rahman Emran](https://github.com/JehadurRE)
