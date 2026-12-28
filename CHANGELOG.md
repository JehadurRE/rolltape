# Changelog

## 0.7.0

### Added

- Narrated-tour timing. `Cue "<name>"` marks a named point on the exported clock; `rolltape <tape> --cues cues.json` exports every cue, chapter, and action with exact `startMs`/`endMs` for narration alignment, plus `pointer-down` / `selector-ready` / `navigation-ready` point events at their actual media timestamps and a `settings` block (`colorScheme`, `camera`, `attribution`). `Audio <file> at=<cue>` (or `@<cue>`) starts a track at a named cue/chapter (fade-in moves with it) and `Caption "<text>" at=<cue>` (or `@<cue>`) places a caption at the same point; unknown or duplicate cue names are positioned validation errors.
- `Set Capture continuous` (default `steps`, unchanged): real frames are sampled during `Goto`/`Click`/`Scroll`/`Wait`/`Sleep`, so loading states, scrolling, and navigation are retained with real browser pacing, and page animations keep running. A 2.5s async result stays 2.5s and the following cue lands within one frame of the rendered result. Capture cache version 5 stores the intermediate frames and real durations.
- `Set Camera fit|zoom` (default `zoom`): `fit` keeps the viewport fixed — no auto zoom/pan, explicit `Zoom` held — for forms and long tutorials. The zoom camera merges nearby clicks and starts each move from the current interpolated position (ease-in-out span weights), regression-tested with two clicks 300ms apart.
- Precise selectors and redirect-safe clicks. `Click <target> wait-url=<pattern>` (glob, `/regex/`, or substring) and/or `wait=<selector>` await the destination before the next snapshot (`timeout=` bounds them). `exact=true` / `role=button[name="Save" exact]` matches an exact accessible name; `nth=<n>` (0-based, or `nth=last`) picks an occurrence among visible matches on `Click`/`Hover`. A target matching multiple visible elements without `nth=` is now an ambiguity error with the match count and the fix, instead of a silent first-match click.
- `Set Attribution "<text>"` (off by default): an attribution footer in a dedicated safe area below the viewport — the native canvas grows taller, fixed 16:9/9:16 canvases reserve the band — readable in light and dark themes, and exposed in the cues manifest, render summaries, MCP results, and the GitHub Action manifest.
- The CLI logs the effective browser color scheme on every run (e.g. `color scheme: neutral (no-preference) (browser; independent of Set Theme dark)`); `rolltape check` reports it too, with the camera preset and attribution.

### Fixed

- Browser theme isolation (#18): `Set Theme` now styles only the video frame/backdrop. Without an explicit `Set ColorScheme`, the website sees a neutral `prefers-color-scheme: no-preference` instead of inheriting the dark frame theme; `Set ColorScheme dark|light` opts the page itself in. Theme variants no longer leak into the page either.
- Continuous overlapping zoom (#18): auto-zoom spans blend by weight instead of the newest span easing from the viewport center, so back-to-back clicks and typing move the camera continuously with no abrupt recentering.
- Click-triggered full-page redirect race (#18): post-action evaluate/screenshot waits bounded for the new document to arrive and settle, and retries on transient context loss — navigation-destroyed execution contexts, screenshot timeouts mid-navigation, and CDP detach errors such as `Not attached to an active page` / `Session closed` — instead of aborting the capture. Real HTML form submits render cleanly.

## 0.6.2

### Fixed

- npmjs.com now shows the README. `npm publish` reads `packages/cli/README.md` for registry metadata before running the `prepack` lifecycle script, so copying the README only in `prepack` left rolltape@0.6.1 with "This package does not have a README". The docs copy (`packages/cli/scripts/copy-docs.mjs`) now runs during `build` and explicitly in the publish workflow before `npm publish`, with a non-empty check on `README.md`/`LICENSE`; relative links and images are rewritten to absolute GitHub URLs so they render on npmjs.com.
- GitHub Action: `out-dir: ..` is now rejected when `upload` is true (previously only `../<dir>` was), matching the in-workspace requirement.

## 0.6.1

### Fixed

- GitHub Action `upload: true` (the default) no longer fails with `Unable to get ACTIONS_RUNTIME_TOKEN`. The render step uploaded in-process via `@actions/artifact`, but a composite action's run steps do not receive the runtime token. `action.yml` now uploads the rendered output directory (including `rolltape-manifest.json`, kept 14 days) with `actions/upload-artifact@v4` after rendering, guarded by the `upload` input and `!cancelled()` so the manifest is still available when a tape fails. A new CI job renders a smoke tape through `./` with `upload: true`, downloads the artifact, and verifies its contents. The pull request comment now links the artifact only when `upload` is enabled.
- Action input validation: with `upload` on, `out-dir` must be a directory inside the workspace (not the workspace itself), so the artifact contains only the renders; `artifact-name` rejects `.`/`..`.
- CLI: `rolltape record --width/--height` are validated (200–3840 / 200–2160, matching `Set Width`/`Set Height`) before launching a browser instead of passing `NaN` to Playwright, and `--format` help lists `webm,webp` too.

### Changed

- README leads with the full output showcase (MP4 H.264 High, WebM VP9/AV1, GIF, animated WebP, APNG, the self-contained interactive HTML player, 16:9/1:1/9:16/4:3 canvases, SRT/VTT subtitles, audio ducking/SFX, side-by-side `Compare`, Bangla font fallback) and adds JehadurRE/banglafix to "Used by" as the third repo with a merged rolltape demo PR.

## 0.6.0

### Added

- Interactive HTML embed player. `Output demo.html` writes one self-contained file (zero external dependencies, works from `file://`): MP4 + poster embedded as data URIs, chapter scrubber with clickable markers/pills from `TitleCard`/`Chapter`, a captions toggle synced to `Caption` cues, click hotspots at their timestamps with seek-on-click, play/pause, scrub, 0.75x-2x speed, mute, fullscreen, Space/Left/Right keys, dark/light from `Set Theme`. Embedded JSON is script-escaped and user strings render via `textContent` only. `--format html` works too; aspect extras skip `.html` (the player is for the primary canvas).
- GitHub Action visual regression by sampled frames. Byte-identical outputs keep the hash fast-path and PNGs keep pixelmatch; GIF/MP4/WebM/WebP/APNG baselines now decode evenly spaced sampled frames (ffmpeg) into raw RGBA and pixel-diff each pair against `threshold`, so a visually identical re-encode no longer reports as changed. The PR comment and `rolltape-manifest.json` report changed frames and max/mean diff; missing baselines and dimension mismatches report cleanly.
- `rolltape init --template basic|upload|mock|mobile|social` (default `basic`, `--out`/`--force` unchanged; `upload` also writes its `sample.txt` fixture), plus the matching starter gallery in `examples/` (`basic.tape`, `upload.tape`, `mock.tape`, `mobile.tape`, `social.tape`, `examples/README.md`), each validated in tests.
- README "Used by" lists only repos with merged rolltape demo PRs (Bijoy2Unicode, syloti-nagri-bangla-translator).

### Fixed

- Mobile recordings of pages without a viewport meta tag: Chromium lays such pages out ~980px wide scaled into the device viewport, and measured click boxes were stored in those layout coordinates, so cursor, zoom, highlight, and HTML-player hotspots landed off-frame (hotspots clamped to the corner). Boxes are now mapped into captured-frame coordinates by the visual viewport scale (mouse input stays in layout coordinates, so clicks still land); capture cache version 3 re-records old captures once.
- HTML player portrait video no longer stretches to the player width: the stage is capped at `75vh` with the aspect ratio preserved, the hotspot overlay is aligned to the actual video box rather than the letterbox, and toggleable captions moved from an overlay on the burned-in captions to a dedicated caption bar below the stage.

## 0.5.0

### Added

- Device frames and presets. `Set WindowFrame iphone|android|tablet` draws a bezel, rounded screen, dynamic island (iPhone) or camera hole (Android/tablet), optional status bar (`Set StatusBar`), home indicator, and side buttons; `macos|browser|none` are unchanged. `Set Device iphone-15|pixel-8|ipad` presets the viewport (393×852 / 412×915 / 810×1080), matching frame, capture density, and Playwright mobile user agent/touch/`isMobile` in the recorder. Explicit `Width`/`Height`/`Scale`/`WindowFrame`/`Cursor`/`Padding` still win.
- Title/outro cards and chapters. `TitleCard "<title>" ["<subtitle>"] [duration]`, `OutroCard ...`, and `Chapter "<name>"`. Cards are composited on the backdrop with the caption font stack (bundled Noto Sans Bengali, so Bangla titles do not tofu) and sit on the virtual clock: the title card offsets every mark, the outro extends the duration. Chapters are emitted as MP4 chapter metadata (ffmetadata via `-map_metadata`) and as `chapter-N` cues in the `.vtt` sidecar, with title-card time included.
- Audio engine. `Set Sound on` mixes subtle click/keystroke SFX at click and typed-character timestamps; the WAVs under `packages/encoder/assets/sfx` are procedurally generated (CC0, documented there) and ship in the CLI tarball beside `dist/fonts`. `Audio <file> [volume=0.3] [fade=1s] [kind=music|voice]` adds music/voiceover, resolved through tape path confinement (`--allow-outside-paths` honored); music ducks under voice with `sidechaincompress`, `afade` handles fades, `loudnorm` targets about -16 LUFS. MP4 encodes AAC, WebM encodes Opus, GIF/WebP/APNG/PNG ignore audio. Encoded outputs are cached (`.rolltape/encoded`): audio edits invalidate the encode without re-recording or re-compositing visual frames.
- Spring camera and Compare. `Set Motion smooth|spring` (default `smooth`, unchanged) selects a critically damped spring camera; `Set FollowCursor true` keeps the zoomed camera on the cursor. `Compare <before>` with `Set Compare split|slider` renders a before image (or a `.tape` recorded for its last frame) beside the recording, fixed split or animated divider, under the same path confinement.
- Example: `examples/device/` (device frame, Bangla title card, chapters, sound, music, compare, spring camera in one tape).

## 0.4.0

### Added

- Production format pipeline. MP4 is H.264 High profile, `yuv420p`, `+faststart`; `Set Quality draft|standard|high` maps H.264 CRF 26/20/17 and VP9/AV1 CRF 40/34/28 (`standard` is the previous behaviour). `Set WebmCodec vp9|av1` picks the WebM codec (AV1 via the bundled libaom; smaller, much slower). New `.apng` output (loops forever), `Set WebpQuality 0-100` (default 78) for animated WebP, and `.srt`/`.vtt` caption sidecars with the burned-in timing — overlapping cues end when the next caption starts, variant suffixes apply. `--format` accepts `apng,srt,vtt` too.
- Aspect presets: `Set Aspect native|16:9|1:1|9:16|4:3` renders the primary canvas at exactly 1920×1080, 1080×1080, 1080×1920, or 1440×1080 with the window fitted on the backdrop (9:16 keeps the social placement bias toward the active zoom target). `Set Aspects 16:9,1:1,9:16` also writes each visual output at those canvases, suffixed `-16x9` and so on. `Set Social true` still writes its 720×1280 `-9x16.mp4`.
- `Upload <target> <file> [file...]` sets files on an `<input type="file">`, hidden inputs included. Paths resolve relative to the tape, must exist (positioned error otherwise), and their contents are part of the capture cache key.
- `Mock <METHOD|*> <urlPattern> <status> [json|fixture] [delay=<duration>]` stubs a network route deterministically, and `MockHar <file.har>` replays a HAR file. Mocks declared before the first `Goto` are installed before navigation; later mocks apply from that point. Fixture contents bust the capture cache. Fixtures must not contain real tokens; request headers are never logged.
- `Set Font <path|family>` puts a font file (relative to the tape) or installed family first for captions, window title, key badges, and the watermark, keeping the script fallbacks after it. Composite-only: changing it reuses the capture cache. A missing font file is a positioned error.
- `Set MaxSize` alias of `MaxGifSize`, plus a CLI `--max-size` override. The GIF ladder now tries palette colours 256, then 128, then 64 before lowering fps and width. `Set Fps 60` is documented; GIFs stay capped at 15 fps.
- Examples: `examples/upload/`, `examples/mock/`, `examples/formats/`.

### Changed

- Tape file paths are confined to the tape directory by default: `Upload`, `Mock` fixtures, `MockHar`, and a `Set Font` file must resolve inside the tape's folder (symlinks included), so an untrusted tape cannot read arbitrary host files. Trusted local tapes can opt out with `--allow-outside-paths` (CLI `run`/`check`, MCP `allowOutsidePaths`); the GitHub Action has no opt-out. Escapes are positioned errors naming the directive.
- A `Set Font` file that exists but cannot be registered (corrupt or unreadable) now fails with an error naming the font path, instead of silently falling back to another face.
- Capture cache version 2: the fingerprint now includes `Upload`/`Mock`/`MockHar` file contents, so old caches are ignored once and re-recorded.

## 0.3.1

### Fixed

- Captions, window titles, and key badges in Bangla (and other non-Latin scripts) rendered as tofu boxes. The compositor drew text with a single Latin font family and the rasterizer never fell back. It now uses a fallback stack — primary face, bundled Noto Sans Bengali (Regular + SemiBold, OFL, shipped in `dist/fonts`), then per-script system families (Noto, Kohinoor Bangla, Nirmala UI, PingFang, …) — so mixed Bangla/English captions shape correctly even on machines and CI runners with no Bengali system font.

## 0.3.0

### Added

- `Set Scale 1|2|3` capture density, default `2` (retina). The browser records at that `deviceScaleFactor` and the compositor draws chrome, cursor, and captions at the same density, so MP4/WebM/WebP/PNG outputs are `Scale` times the CSS size. GIFs still cap at 1200px wide and shrink fps, then width, to fit `MaxGifSize`. Set `Scale 1` for the previous CSS-pixel output size.
- `Highlight <target> [duration]` (default `1.6s`): the cursor glides to the target, the page dims around it, and a glowing outline holds for the duration. Applied in the composite; changing the duration reuses the capture cache.
- `Drag <from> <to> [duration]` (default `900ms`): a real pointer press, move, and release between two targets, for sliders, sortable lists, and other pointer-based drags. Both targets should share a viewport.
- `rolltape demo.tape --watch` re-renders whenever the tape changes and serves the latest outputs at `http://127.0.0.1:4317/` (`--watch-port` to change, `0` for a free port). A broken edit reports the error and keeps watching.
- GitHub Action `commit: true` opt-in: on a push to `main`, `release`, or `release/*`, changed renders are copied onto their declared `Output` paths and committed with `contents: write`. It never force-pushes, and pull request runs never copy or commit. `commit-message` defaults to `chore: update rolltape renders [skip ci]`.

### Changed

- Default output dimensions doubled with the new `Scale 2` default. Tapes that need the old size should add `Set Scale 1`. No existing directive changed meaning.

## 0.2.1

- The README is now rendered with rolltape itself: hero GIF, before/after frames, the light/dark × English/Bangla variant gallery, and a pull request comment preview, all from the tapes in `examples/`. This release exists so the npm page picks up the new visuals. No CLI behaviour changes.

## 0.2.0

### Added

- GitHub Action `uses: JehadurRE/rolltape@v0`. It renders `.tape` files, uploads the `rolltape` artifact plus `rolltape-manifest.json`, and posts one pull request comment (`<!-- rolltape-pr-comment -->`) that later runs edit in place. PNG baselines use pixelmatch; GIF and video baselines compare by hash. The default change threshold is `0.001`.
- `rolltape mcp`, a stdio MCP server (`@rolltape/mcp`) with `rolltape_check`, `rolltape_init`, `rolltape_render`, and `rolltape_list_directives`.
- Agent skill at `skills/rolltape/SKILL.md` for Cursor, Claude Code, and Codex. It tells the agent to list directives, init a tape, check it, then render.
- Variant matrix example at `examples/variants/launch.tape`. One tape renders light/dark × English/Bangla (`launch-light-en.gif`, `launch-dark-bn.gif`, and the other two cells). The sample page reads `rt.theme` and `rt.locale`.

### Fixed

- Standalone `npx rolltape`. The published CLI bundles the `@rolltape/*` workspace packages and keeps `playwright`, `@napi-rs/canvas`, and `ffmpeg-static` external. The entry check follows the `npx` symlink with `realpathSync`. `prepack` copies the root README and LICENSE next to the CLI.

## 0.1.0

- Initial release of the `.tape` DSL, deterministic Playwright recorder, compositor, and encoder.
