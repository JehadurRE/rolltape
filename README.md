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

## One recording, every output a launch needs

The same `.tape` recording renders to all of these — no re-recording per format:

| Output | Details |
| --- | --- |
| **MP4** | H.264 High profile, `yuv420p`, `+faststart` streaming; AAC audio and chapter metadata when the tape declares them. `Set Quality draft\|standard\|high` picks the CRF. |
| **WebM** | VP9 by default, AV1 with `Set WebmCodec av1` (smaller, slower); Opus audio when declared. |
| **GIF** | Two-pass palette with a colour/fps/width ladder that fits `Set MaxSize` — made for READMEs and pull request comments. |
| **Animated WebP / APNG** | Retina-density WebP at `Set WebpQuality`; looping APNG for places that reject GIF/WebP but render PNG. Plus a PNG poster frame. |
| **Interactive HTML player** | `Output demo.html` writes one self-contained file (zero external dependencies, works from `file://`): embedded MP4 + poster, chapter scrubber, captions toggle, click hotspots with seek-on-click, 0.75x–2x speed, fullscreen, keyboard controls. |
| **Any canvas** | Native size, or exact 16:9 (1920×1080), 1:1 (1080×1080), 9:16 (1080×1920), and 4:3 (1440×1080) via `Set Aspect` — or several at once with `Set Aspects 16:9,1:1,9:16`. |
| **Subtitles** | `.srt` and `.vtt` caption sidecars with the burned-in timing; the `.vtt` also carries `chapter-N` cues from `Chapter` marks. |
| **Audio** | `Audio` mixes music/voiceover with fades, music ducked under voice (`sidechaincompress`), loudness-normalised to about −16 LUFS; `Audio … at=<cue>` starts a track and `Caption … at=<cue>` places a caption at a named `Cue`/`Chapter` for narration alignment, and `--cues cues.json` exports every cue/chapter/action plus `pointer-down`/`selector-ready`/`navigation-ready` event timestamps. `Set Sound on` adds click/keystroke SFX at the real timestamps. |
| **Narrated tours** | `Set Capture continuous` samples real frames during `Goto`/`Click`/`Scroll`/`Wait`/`Sleep` and keeps real browser pacing (loading, scrolling, and navigation included); the default `steps` clock stays fast and deterministic. `Set Camera fit` keeps the viewport fixed for forms/long tutorials. `Set Theme` styles only the video frame — the website `prefers-color-scheme` stays neutral unless you `Set ColorScheme dark`, and the CLI logs the effective scheme on every run. Optional `Set Attribution "…"` adds a footer safe area below the viewport. |
| **Before/after Compare** | `Compare <before.png\|before.tape>` shows the before state beside the recording, fixed split or animated slider (`Set Compare split\|slider`), with Before/After labels. |
| **Bangla that renders** | Captions, title cards, and key badges use a font fallback stack with bundled Noto Sans Bengali, so Bangla (and mixed Bangla/English) text shapes correctly instead of tofu — even on CI runners with no Bengali system font. |

Tapes can also `Upload` a file into a hidden file input and `Mock` API responses, so demos record deterministically offline and in CI. See [`examples/upload/`](examples/upload/), [`examples/mock/`](examples/mock/), and [`examples/formats/`](examples/formats/). Device frames (`Set Device iphone-15`), title/outro cards, chapters, a spring camera, and `Compare` are in [`examples/device/`](examples/device/).

## Quick start

```bash
npm install -D rolltape
npx rolltape init
npx rolltape demo.tape --serve "npm run dev"
```

`init` writes `demo.tape` (`--template basic|upload|mock|mobile|social` picks a starter; see [`examples/`](examples/)). `--serve` starts your dev server, waits until the tape's `Goto` URL answers, records, then stops the server.

You need Node 20 or newer and a Chrome or Chromium binary. Playwright's Chromium works (`pnpm exec playwright install chromium`). `ffmpeg` is bundled through `ffmpeg-static`.

`npx rolltape` installs this package on its own. The published build inlines the tape parser, recorder, compositor, and encoder. `playwright`, `@napi-rs/canvas`, and `ffmpeg-static` stay external dependencies.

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

The picture is a rolltape render of [`examples/showcase/comment.html`](examples/showcase/comment.html). The sizes and the 7.2s duration are the hero file. Diffs are visual, not byte-based: byte-identical outputs take a hash fast-path, PNGs compare pixel by pixel (pixelmatch), and GIF/MP4/WebM/WebP/APNG outputs decode evenly spaced sampled frames with ffmpeg and pixel-diff each pair. A worst-frame ratio above `threshold` (default `0.001`, 0.1% of pixels) counts as a visual change, so a re-encode that looks the same stays quiet. The comment reports max/mean diff and changed frames; caption sidecars and `.html` players compare by hash. A missing baseline or a dimension mismatch reports as added/changed without failing the run.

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
| `upload` | `true` | Upload rendered files, including `rolltape-manifest.json`, as a workflow artifact (`yes`/`on`/`1` also count as true). `out-dir` must be inside the workspace when this is on. |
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

`rolltape-manifest.json` has `version`, `sha`, `threshold`, `tapes`, `failures`, and `outputs`. Each output records `tape`, `file`, `format`, `bytes`, `sha256`, and `diff` (`status`, `ratio`, `method`, pixel counts for PNGs, and `framesCompared`/`changedFrames`/`maxRatio`/`meanRatio` for sampled-frame diffs). When the render reports them, it also records `frames`, `fps`, `width`, `height`, `durationMs`, and `variant`.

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
  encoder --> files["GIF, MP4, WebM, WebP, APNG, PNG, SRT, VTT, HTML"]
```

The recorder captures the page without a cursor. The compositor draws the backdrop, window chrome, cubic-bezier cursor, click ripples, zoom, captions, and the optional `made with rolltape` mark. The encoder writes the files.

The cache key is the viewport, `Scale`, locale, color scheme, mask selectors, the `Set Device` preset (mobile user agent and touch), and the actions that change the page (including `Drag` endpoints, the `Highlight` target, `Click` `wait=`/`wait-url=`/`exact=`/`nth=`, `Upload` file contents, and `Mock`/`MockHar` fixtures). `Caption`, `Sleep`, zoom amount, highlight duration, `Background`, `Padding`, `WindowFrame`, `Cursor`, `Font`, `Aspect`, title/outro cards, chapters, `Audio`, `Compare`, `Sound`, `Motion`, `Camera`, `Attribution`, and the encoder quality settings are applied after capture. Editing them does not require a new browser run when `.rolltape/cache` is warm. Encoded outputs are cached too (`.rolltape/encoded`): an unchanged tape skips compositing, and an audio edit re-encodes from the cached capture without re-compositing visual frames.

## Tape reference

Commands and `Set` keys are case-sensitive. `click` is rejected; the message suggests `Click`. A line starting with `#` is a comment. A `#` inside a token, such as `#submit` or `#070b16`, is not a comment. Quote text that contains spaces.

A tape needs one `Goto` with an `http`, `https`, or `file` URL, and it must stay under 120 seconds. With no `Output` line, rolltape writes `rolltape.gif` and `rolltape.png`.

Targets are visible text, a CSS selector (`#id`, `.class`, `[attr]`), `role=button[name="Save"]`, or `testid=submit`. Durations look like `500ms` or `1.5s`.

Repeated controls: add `exact=true` (or `role=button[name="Save" exact]`) for an exact accessible name — text targets are exact by default, role names match as substrings without it — and `nth=<n>` (0-based, or `nth=last`) to pick an occurrence among visible matches, e.g. `Click "Delete" nth=1`. Without `nth=`, a target matching multiple visible elements is an ambiguity error reporting the match count and the fix, never a silent first-match click. The same `exact=`/`nth=` options work on `Hover`, and `[nth=1]` / `[exact=true]` suffixes work on any target.

### Commands

| Command | Syntax | What it does |
| --- | --- | --- |
| `Output` | `Output <file> [file...]` | Files to write, one recording for all of them. The extension picks the format: `.gif`, `.mp4`, `.webm`, `.webp`, `.png`, `.apng`, `.srt`/`.vtt` caption sidecars, and `.html` for the interactive embed player. |
| `Set` | `Set <Key> <value>` | Set one option. Keys are below. |
| `Goto` | `Goto <url>` | Open an `http`, `https`, or `file` URL. Required. |
| `Click` | `Click <target> [exact=true] [nth=<n>] [wait-url=<pattern>] [wait=<selector>] [timeout=<duration>]` | Click a target. Draws a ripple on the synthetic cursor. `wait-url=` (glob such as `"**/done"`, a `/regex/`, or a substring) and/or `wait=` await the destination URL / a ready selector before the next snapshot — for form submits and async results. Default timeout 15s. |
| `Type` | `Type [target] <text> [delay]` | Type into the focused element, or into a target. Delay is per character, default `30ms`, range `0ms`–`2000ms`. |
| `Key` | `Key <key>` | Press a key or chord. `Cmd` and `Meta` become `Meta`. `Key Enter`, `Key Control+K`. |
| `Press` | `Press <key>` | Alias of `Key`. |
| `Hover` | `Hover <target> [exact=true] [nth=<n>]` | Move the pointer onto a target. |
| `Scroll` | `Scroll [target] <up\|down\|left\|right> <pixels>` | Scroll the page, or a target, by 1–20000 pixels. |
| `Wait` | `Wait <target>`, `Wait "text"`, `Wait text="Ready"`, or `Wait 1s` | Wait until text or a selector is visible, or wait a duration. Timeout default is 15s, maximum 120s. |
| `Sleep` | `Sleep <duration>` | Hold the last frame. Maximum 30s. |
| `Zoom` | `Zoom <target> <scale> [duration]` | Move the camera onto a target. Scale is 1–4. Default duration is 1s. |
| `Highlight` | `Highlight <target> [duration]` | Spotlight a target: cursor glides to it, the page dims around it, and a glowing outline holds. Default duration is 1.6s, maximum 30s. |
| `Drag` | `Drag <from> <to> [duration]` | Press on one target, drag to another, release — sliders, sortable lists, pointer-based drags. Default duration is 900ms, range 100ms–30s. Both targets should share a viewport. |
| `Caption` | `Caption <text> [duration] [at=<cue>]` | Draw a caption. Default duration is 2s. Maximum 30s. `at=<cue>` (or `@<cue>`) places it at a named `Cue`/`Chapter` as an overlay, matching `Audio at=`, instead of advancing the sequential clock. |
| `Mask` | `Mask <selector>` | Redact a CSS selector, on top of the automatic masks. |
| `Screenshot` | `Screenshot [file]` | Write a PNG of the current composited frame. The last `Screenshot` also chooses the poster used by an `Output` `.png`. With no `Screenshot`, the poster is the frame at 72% of the duration. |
| `Upload` | `Upload <target> <file> [file...]` | Set files on an `<input type="file">`, hidden inputs included — the styled-button file picker pattern. Paths are relative to the tape file, must exist, and must stay inside the tape directory (see below). Captures one state after the files land. |
| `Mock` | `Mock <METHOD\|*> <urlPattern> <status> [json\|fixture] [delay=<duration>]` | Stub a network route. The body is inline JSON or a fixture file relative to the tape. Declared before `Goto`, it is installed before navigation; a later `Mock` applies from that point. Captures no state. |
| `MockHar` | `MockHar <file.har>` | Replay recorded responses from a HAR file relative to the tape. Unmatched requests fall through to the network. |
| `TitleCard` | `TitleCard "<title>" ["<subtitle>"] [duration]` | Prepend a title card (backdrop + title/subtitle, caption font stack, so Bangla does not tofu) on the virtual clock. Default duration is 2s, maximum 30s. One per tape. |
| `OutroCard` | `OutroCard "<title>" ["<subtitle>"] [duration]` | Append an outro card after the recording. Default duration is 2s. One per tape. |
| `Chapter` | `Chapter "<name>"` | Mark a chapter here. Emitted as MP4 chapter metadata and as `chapter-N` cues in the `.vtt` sidecar; times include any title card. |
| `Cue` | `Cue "<name>"` | Mark a named narration cue here. Exported by `--cues <file>` (with chapter/action and `pointer-down`/`selector-ready`/`navigation-ready` event times); `Audio … at=<name>` starts a track and `Caption … at=<name>` places a caption at this point. Names must be unique across cues/chapters. |
| `Audio` | `Audio <file> [volume=0.3] [fade=1s] [kind=music\|voice] [at=<cue>]` | Mix background music or a voiceover into MP4 (AAC) and WebM (Opus); GIF/WebP/APNG ignore audio. `at=<cue>` (or `@<cue>`) starts the track at a named `Cue`/`Chapter` instead of t=0. `fade` is fade in and out. Music ducks under `kind=voice` (`sidechaincompress`), and the mix is `loudnorm`ed to about -16 LUFS. Repeat for music + voice. Path is confined to the tape directory. |
| `Compare` | `Compare <before.png\|before.tape>` | Before/after: a before image, or a `.tape` recorded for its last frame, shown beside the recording with Before/After labels. Layout is `Set Compare`. Path is confined to the tape directory. |
| `Variant` | `Variant <name=a,b> [name=a,b...]` | Render every combination. Each `Goto` receives `rt.<name>` query parameters. Output names gain a suffix such as `launch-dark-bn.png`. |

`theme` values are `light` and `dark`. `locale` is a BCP 47 tag such as `en` or `bn`. `Set Theme both` is the same theme axis as `Variant theme=light,dark`. Variant suffixes apply to caption sidecars too: `demo-dark-bn.srt`.

```tape
Mock POST "**/api/convert/**" 200 fixtures/convert.json delay=250ms
Mock GET "**/api/me" 200 "{\"ok\":true}"
Mock * "**/analytics/**" 204

Goto http://localhost:3000
Upload "#file-input" demo/sample.docx
```

`Mock` makes a demo deterministic when the real API is down, slow, or not safe to call from CI: the response comes from the tape, so the recording is the same offline. Fixture contents are part of the capture cache key — edit the fixture and the next render re-records. **Fixtures must not contain real tokens or secrets**; they are committed next to the tape. rolltape never logs request headers. `Upload` is for flows behind a hidden file input, such as a `.docx` converter: name the input and the file, and the page reacts as if a user picked it. Files a tape reads (`Upload`, `Mock` fixtures, `MockHar`, a `Set Font` file, `Audio`, `Compare`) are confined to the tape's directory by default — `..`, absolute paths outside it, and symlinks pointing out are positioned errors, so an untrusted tape cannot read arbitrary host files. Trusted local tapes can opt out with `rolltape demo.tape --allow-outside-paths` (also on `rolltape check`); the GitHub Action has no opt-out.

### Narrated tours: cues, cue-aligned audio, continuous capture

```tape
Output tour.mp4
Set Capture continuous
Audio narration-ready.mp3 kind=voice at=ready
Audio music.mp3 volume=0.2

Goto http://localhost:3000
Click "Start" wait="#result"
Cue "ready"
Caption "Result ready" at=ready
Chapter "Results"
Click "Next"
```

`Cue "<name>"` marks a point on the exported clock. `rolltape tour.tape --cues cues.json` writes every cue, chapter, and action with exact `startMs`/`endMs`, plus point events — `pointer-down`, `selector-ready`, and `navigation-ready` — at their actual media timestamps and a `settings` block (`colorScheme`, `camera`, `attribution`), so a voice track can be cut to the frame where the action lands. `Audio <file> at=<cue>` (or `@<cue>`) starts that track at the cue instead of t=0, and `Caption "<text>" at=<cue>` (or `@<cue>`) places a caption at the same point. With `Set Capture continuous`, `Goto`, `Click` (including its `wait=`/`wait-url=` await), `Scroll`, `Wait`, and `Sleep` keep their real browser duration and intermediate frames are sampled while they run — loading states, scrolling, and navigation survive, so a 2.5s spinner stays 2.5s in the export and the following cue lands within one frame of the rendered result. The default `Set Capture steps` is unchanged: fast, deterministic still states on a virtual clock.

### Settings

| Key | Values | Default | |
| --- | --- | --- | --- |
| `Viewport` | `<width>x<height>` | `1280x800` | Set width and height together. |
| `Width` | 200–3840 | `1280` | Viewport width in pixels. |
| `Height` | 200–2160 | `800` | Viewport height in pixels. |
| `Fps` | 1–60 | `24` | Frames per second. `Set Fps 60` is allowed for MP4/WebM/WebP/APNG; GIF output stays capped at 15 fps and 1200px wide. Higher fps composites and encodes more frames, so render time grows with it. |
| `Theme` | `light`, `dark`, `both` | `dark` | Video frame/backdrop theme only — it never sets the website `prefers-color-scheme`. `both` renders light and dark frames. |
| `ColorScheme` | `light`, `dark`, `no-preference` | `no-preference` | The website's `prefers-color-scheme`, decoupled from `Theme`. Neutral by default; `Set ColorScheme dark` is how a page itself opts into dark styling. Every CLI run logs the effective scheme, e.g. `color scheme: neutral (no-preference) (browser; independent of Set Theme dark)`. |
| `Capture` | `steps`, `continuous` | `steps` | `steps` is the deterministic still-state virtual clock. `continuous` samples real frames during `Goto`/`Click`/`Scroll`/`Wait`/`Sleep`, preserves loading/scrolling/navigation and real browser pacing, and keeps page animations running — for narrated walkthroughs. |
| `Camera` | `fit`, `zoom` | `zoom` | `fit` keeps the viewport fixed — no auto zoom/pan and explicit `Zoom` is held — for forms and long tutorials. `zoom` is the auto-zoom camera: nearby clicks merge and each move starts from the current interpolated position, with no recenter jump. |
| `Attribution` | `"<text>"`, `off` | off | Optional attribution footer in a dedicated safe area below the viewport (native canvas grows taller; 16:9/9:16 reserve the band), readable in light and dark themes. Exposed in the `--cues` manifest `settings`, render summaries, and the GitHub Action manifest. |
| `Locale` | BCP 47 tag | `en-US` | Browser locale passed to Playwright. `en` is sent as `en-US`, `bn` as `bn-BD`. |
| `Background` | color or `linear-gradient()` | theme backdrop | Padding behind the window. See the two presets below. |
| `Padding` | 0–400 | `72` | Pixels of backdrop around the window. |
| `WindowFrame` | `macos`, `browser`, `none`, `iphone`, `android`, `tablet` | `macos` | Chrome drawn around the page. `mac`/`osx` mean `macos`, `chrome` means `browser`. Device frames draw a bezel, rounded screen, dynamic island (iPhone) or camera hole (Android/tablet), home indicator, and side buttons. |
| `Device` | `iphone-15`, `pixel-8`, `ipad` | none | Preset: viewport 393×852 / 412×915 / 810×1080, the matching device frame, capture density, padding 48, cursor off, and Playwright's mobile user agent, touch, and `isMobile` for that device. Explicit `Width`/`Height`/`Scale`/`WindowFrame`/`Cursor`/`Padding` win in any order. |
| `StatusBar` | `true`, `false` | `true` | Time, signal, and battery drawn inside device frames. |
| `Sound` | `on`, `off` | `off` | Mix subtle bundled click and keystroke sounds at click and typed-character timestamps (MP4/WebM only). The WAVs are procedurally generated and CC0 (`packages/encoder/assets/sfx`). |
| `Motion` | `smooth`, `spring` | `smooth` | Camera motion. `smooth` is the original easing; `spring` is a critically damped spring (no overshoot) for zoom center and scale. |
| `Compare` | `split`, `slider` | `split` | `Compare` layout: fixed side-by-side split, or a divider that sweeps across the frame. |
| `FollowCursor` | `true`, `false` | `false` | While zoomed, keep the camera following the cursor instead of holding the zoom target. |
| `Cursor` | `smooth`, `none` | `smooth` | Synthetic cursor. `off` and `hidden` mean `none`. |
| `AutoZoom` | `true`, `false` | `true` | Zoom toward clicks and typing. |
| `ZoomScale` | 1–4 | `1.5` | How far auto-zoom pushes in. |
| `Scale` | `1`, `2`, `3` | `2` | Capture density (`deviceScaleFactor`). Outputs are `Scale` times the CSS size; GIFs still cap at 1200px wide and fit `MaxGifSize`. `1` restores CSS-pixel output. |
| `CaptionStyle` | `lower-third`, `subtitle`, `minimal` | `lower-third` | Caption treatment. |
| `MaxGifSize` | 50KB–50MB | `4MB` | The GIF size budget. The encoder tries palette colours 256, then 128, then 64 before lowering fps, then width, until the file fits or it reaches 8 fps, 480px, and 64 colours. |
| `MaxSize` | 50KB–50MB | `4MB` | Alias of `MaxGifSize`; whichever is written last wins. The CLI `--max-size` overrides both. |
| `Quality` | `draft`, `standard`, `high` | `standard` | Encoder quality. H.264 CRF 26/20/17, VP9 and AV1 CRF 40/34/28. `standard` is the previous behaviour. |
| `WebmCodec` | `vp9`, `av1` | `vp9` | WebM video codec. `av1` (libaom, in the bundled ffmpeg) is smaller at the same CRF but much slower to encode. |
| `WebpQuality` | 0–100 | `78` | Animated WebP quality. Frames keep their capture density. |
| `Aspect` | `native`, `16:9`, `1:1`, `9:16`, `4:3` | `native` | Primary canvas. `native` is viewport plus padding; presets are exactly 1920×1080, 1080×1080, 1080×1920, and 1440×1080, with the window fitted on the backdrop. The 9:16 placement keeps the social bias toward the active zoom target. |
| `Aspects` | comma list of `16:9`, `1:1`, `9:16`, `4:3` | none | Also write each visual output at these canvases, suffixed `-16x9`, `-1x1`, `-9x16`, `-4x3`. Sidecars are written once. |
| `Font` | font file or family | built-in stack | Caption, window title, key badge, and watermark font. A path (`.ttf`, `.otf`, `.woff`, `.woff2`) resolves relative to the tape and must exist; anything else is an installed family name. Script fallbacks stay after it, so Bangla captions keep shaping. Composite-only: changing it reuses the capture cache. |
| `Social` | `true`, `false` | `false` | Also write a 720×1280 MP4, reframed along the camera path. `demo.gif` produces `demo-9x16.mp4`. Independent of `Aspect`/`Aspects`; with both, the 1080×1920 extra is `demo-9x16-1080x1920.mp4`. |
| `Watermark` | `true`, `false` | `true` | Draw the small `made with rolltape` mark. |

Booleans also accept `on`, `off`, `yes`, `no`, `1`, and `0`.

When `Background` is omitted, the theme supplies a backdrop:

| Theme | Preset |
| --- | --- |
| dark | `linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)` |
| light | `linear-gradient(145deg, #f8fafc 0%, #e7eef8 50%, #f3e8ff 100%)` |

A custom background is one of `black`, `white`, `transparent`, `red`, `blue`, `green`, `gray`, `grey`, `orange`, `purple`, `pink`, `teal`, `navy`, `silver`, `maroon`, `olive`, `lime`, `aqua`, `fuchsia`, `yellow`, `cyan`, `magenta`, a `#rgb` / `#rgba` / `#rrggbb` / `#rrggbbaa` color, `rgb()` / `rgba()` / `hsl()` / `hsla()`, or `linear-gradient()`.

### Output formats

One `Output` line can name every format; they all come from the same recording and composite.

| Format | Encoding | Reach for it when |
| --- | --- | --- |
| `.gif` | Two-pass palette, colour/fps/width ladder inside `MaxSize` | README and PR comments, where video does not autoplay everywhere. |
| `.mp4` | H.264 High profile, `yuv420p`, `+faststart` (moov before mdat); AAC audio and chapter metadata when the tape declares them | Social posts and anywhere a player streams the file. |
| `.webm` | VP9 by default, AV1 with `Set WebmCodec av1`; Opus audio when the tape declares it | Web embeds that want smaller files than MP4. AV1 encodes slowly. |
| `.webp` | Animated WebP at `Set WebpQuality` | Web pages that accept WebP; keeps retina frames. |
| `.apng` | Animated PNG, loops forever | Places that reject GIF/WebP but render PNG. Files are large. |
| `.png` | Poster frame (last `Screenshot`, else 72% of the duration) | Thumbnails, baselines, social cards. |
| `.srt` / `.vtt` | Caption cues with the burned-in timing; overlaps end when the next caption starts. `.vtt` also carries `chapter-N` cues for `Chapter` marks | Uploading captions beside an MP4/WebM, or accessibility review. UTF-8, no BOM. |
| `.html` | One self-contained interactive player: the MP4 and poster embedded as data URIs (zero external dependencies, works from `file://`), chapter scrubber with clickable markers/pills, a captions toggle synced to the burned-in cues, click hotspots at their timestamps (seek on click), play/pause, scrub, 0.75x-2x speed, mute, fullscreen, and Space/Left/Right keys. Dark/light follows `Set Theme`; user strings render via `textContent`, never raw HTML | Docs sites, launch pages, and anywhere a GIF is too dumb and a video host is too much. The file is roughly the MP4 plus a third. |

### Privacy masks

Before each frame is written, rolltape redacts `input[type="password"]`, `input[type="email"]`, and inputs whose autocomplete mentions `password`. It also redacts text matching an email address or a common API-key shape: `sk-…`, `ghp_` / `gho_` / `ghu_` / `ghs_` / `ghr_`, `github_pat_…`, `AIza…`, `xox…`, `AKIA…`, `glpat-…`, Stripe `sk_` / `rk_` / `pk_` keys, and `npm_…`. `Mask "[data-private]"` adds your own selectors.

## CLI

```bash
rolltape demo.tape --serve "npm run dev" --out dist/media --format gif,mp4,png,html
rolltape demo.tape --serve "npm run dev" --watch
rolltape check demo.tape
rolltape init
rolltape record http://localhost:3000 -o demo.tape
rolltape mcp
```

`rolltape <file>` is the default command. It renders GIF, MP4, WebM, WebP, PNG, APNG, SRT/VTT sidecars, and the interactive HTML player, whichever the tape's `Output` lines name.

| Flag | Meaning |
| --- | --- |
| `--serve <cmd>` | Start a command, wait for the tape URL, record, then stop it. |
| `--out <dir>` | Write outputs into this directory. |
| `--format <list>` | Replace outputs, for example `gif,mp4,webm,webp,png,apng,srt,vtt,html`. |
| `--max-size <size>` | GIF size budget for this run, for example `2MB`. Overrides `Set MaxSize`/`Set MaxGifSize`. |
| `--no-cache` | Record again even if the raw capture is cached. |
| `--variant <pair...>` | Render one cell of a matrix, for example `--variant theme=dark locale=bn`. |
| `--verbose` | Print each capture and composite step. |
| `--watch` | Render, then re-render whenever the tape file changes. Serves a preview of the latest outputs that reloads itself after each render. A broken edit prints the error and keeps watching. Ctrl+C stops. |
| `--watch-port <port>` | Preview port for `--watch`. Default `4317`; `0` picks a free port. |

| Command | Flags |
| --- | --- |
| `rolltape check <file>` | Validate syntax and option values. Errors include a line, a column, and a caret. |
| `rolltape init` | `--template basic\|upload\|mock\|mobile\|social` picks a starter (default `basic`; `upload` also writes its `sample.txt` fixture). `-o, --out <file>` writes the tape (default `demo.tape`). `-f, --force` overwrites it. |
| `rolltape record <url>` | `-o, --out <file>` is required. `--headless` hides the browser. `--width` and `--height` default to 1280 and 800. The URL must be `http`, `https`, or `file`. |
| `rolltape mcp` | Start the stdio MCP server. No flags. |
| `--help`, `--version` | Usage, and the current version. |

With `--watch`, the preview at `http://127.0.0.1:4317/` shows every output of the latest render (GIF/PNG/WebP/APNG as images, MP4/WebM as looping video) and refreshes when a re-render lands. `--serve` still applies: the dev server is started for each render and stopped after it.

`record` turns a browsing session into a tape. Selectors prefer visible text, then role, then `data-testid`, then CSS. Close the browser window when you are done.

## How it compares

rolltape records a web page. It does not record native windows, and it does not capture page audio — `Audio` and `Set Sound` mix sound in during encoding.

| | rolltape | Screen Studio | Playwright video | Charm VHS |
| --- | --- | --- | --- | --- |
| Target | Web pages | Any window on macOS | The browser session a script drives | Terminals |
| Authoring | A `.tape` file in git | Record, then edit the timeline | Test code | A `.tape` file in git |
| Cursor, zoom, chrome | Composited after capture | Yes, in the editor | The browser's own picture | Terminal chrome |
| Light, dark, locales | One tape, many renders | A recording each | A script each | No |
| Privacy masking | Automatic, plus `Mask` | Manual | You build it | No |
| Re-render in CI | The GitHub Action | Record again | Run the test again | `vhs` in CI |
| Runs locally | Node 20+ | macOS app | Node | Yes |
| Outputs | GIF, MP4, WebM (VP9/AV1), WebP, APNG, PNG, SRT/VTT, interactive HTML player | Exported video | WebM, unless you configure another format | GIF, MP4, WebM |

## Used by

Repos whose rolltape demo PRs are merged:

- [JehadurRE/Bijoy2Unicode](https://github.com/JehadurRE/Bijoy2Unicode) — Bangla Bijoy-to-Unicode converter; live-preview and `.docx` upload demos.
- [JehadurRE/syloti-nagri-bangla-translator](https://github.com/JehadurRE/syloti-nagri-bangla-translator) — Syloti Nagri <-> Bangla translator; mocked round-trip demo.
- [JehadurRE/banglafix](https://github.com/JehadurRE/banglafix) — BanglaFix: paste Bijoy or messy Unicode Bangla, get clean Unicode back with a before/after diff; GIF, poster, and interactive HTML player demos.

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
