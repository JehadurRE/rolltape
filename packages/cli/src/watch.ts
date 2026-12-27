import { watch, type FSWatcher } from "node:fs";
import { createReadStream } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import type { RenderSummary } from "./render.js";

export interface WatchOptions {
  file: string;
  render: () => Promise<RenderSummary>;
  log?: (message: string) => void;
  onError?: (error: unknown) => void;
  /** Port for the preview server. 0 picks a free port. Omit to disable. */
  previewPort?: number;
  debounceMs?: number;
}

export interface WatchHandle {
  /** Resolves after the first render attempt finishes. */
  ready: Promise<void>;
  previewUrl?: string;
  renderCount: () => number;
  close: () => Promise<void>;
}

const CONTENT_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".png": "image/png",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".apng": "image/apng",
  ".srt": "text/plain; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".html": "text/html; charset=utf-8",
};

/**
 * Render once, then re-render whenever the tape file changes.
 *
 * Editors that save atomically replace the file, which kills a watcher on
 * the file itself, so the parent directory is watched too and filtered to
 * the tape's basename. Renders are serialized: a change that lands during
 * a render queues exactly one follow-up render. A failed render is
 * reported and watching continues.
 */
export async function watchTape(options: WatchOptions): Promise<WatchHandle> {
  const absolute = path.resolve(options.file);
  const log = options.log ?? (() => undefined);
  const onError = options.onError ?? ((error) => log(`error ${messageOf(error)}`));
  const debounceMs = options.debounceMs ?? 250;

  let summary: RenderSummary | undefined;
  let version = 0;
  let renders = 0;
  let running = false;
  let queued = false;
  let closed = false;
  let timer: NodeJS.Timeout | undefined;

  const renderOnce = async (): Promise<void> => {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      do {
        queued = false;
        renders += 1;
        try {
          summary = await options.render();
          version += 1;
          for (const output of summary.outputs) log(`wrote ${output.file}`);
        } catch (error) {
          onError(error);
        }
      } while (queued && !closed);
    } finally {
      running = false;
    }
  };

  const schedule = () => {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void renderOnce();
    }, debounceMs);
  };

  const watchers: FSWatcher[] = [];
  const dirWatcher = watch(path.dirname(absolute), (_event, filename) => {
    if (!filename || filename.toString() === path.basename(absolute)) schedule();
  });
  watchers.push(dirWatcher);
  try {
    watchers.push(watch(absolute, schedule));
  } catch {
    // The directory watcher alone still sees every save.
  }
  for (const watcher of watchers) watcher.on("error", () => undefined);

  let server: Server | undefined;
  let previewUrl: string | undefined;
  if (options.previewPort !== undefined) {
    server = createPreviewServer(() => summary, () => version);
    await new Promise<void>((resolve, reject) => {
      server!.once("error", reject);
      server!.listen(options.previewPort, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : options.previewPort;
    previewUrl = `http://127.0.0.1:${port}/`;
    log(`preview ${previewUrl}`);
  }

  const ready = renderOnce();
  log(`watching ${absolute} (Ctrl+C to stop)`);

  return {
    ready,
    previewUrl,
    renderCount: () => renders,
    close: async () => {
      closed = true;
      if (timer) clearTimeout(timer);
      for (const watcher of watchers) watcher.close();
      if (server) {
        await new Promise<void>((resolve) => server!.close(() => resolve()));
      }
    },
  };
}

function createPreviewServer(getSummary: () => RenderSummary | undefined, getVersion: () => number): Server {
  return createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const summary = getSummary();
    response.setHeader("cache-control", "no-store");

    if (url.pathname === "/version") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ version: getVersion() }));
      return;
    }

    const fileMatch = /^\/file\/(\d+)$/.exec(url.pathname);
    if (fileMatch) {
      const output = summary?.outputs[Number(fileMatch[1])];
      if (!output) {
        response.statusCode = 404;
        response.end("not rendered yet");
        return;
      }
      response.setHeader(
        "content-type",
        CONTENT_TYPES[path.extname(output.file).toLowerCase()] ?? "application/octet-stream",
      );
      createReadStream(output.file).pipe(response);
      return;
    }

    if (url.pathname !== "/") {
      response.statusCode = 404;
      response.end("not found");
      return;
    }

    const items = (summary?.outputs ?? [])
      .map((output, index) => {
        const name = escapeHtml(path.basename(output.file));
        const media =
          output.format === "mp4" || output.format === "webm"
            ? `<video src="/file/${index}?v=${getVersion()}" autoplay loop muted playsinline controls></video>`
            : output.format === "srt" || output.format === "vtt" || output.format === "html"
              ? `<p><a href="/file/${index}?v=${getVersion()}">${name}</a></p>`
              : `<img src="/file/${index}?v=${getVersion()}" alt="${name}" />`;
        return `<figure>${media}<figcaption>${name} · ${output.width}×${output.height}</figcaption></figure>`;
      })
      .join("\n");
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>rolltape watch</title>
<style>body{font-family:system-ui,sans-serif;background:#0b0b10;color:#e4e4e7;margin:24px}figure{margin:0 0 24px}img,video{max-width:100%;border-radius:12px}figcaption{color:#a1a1aa;margin-top:6px;font-size:13px}</style>
</head><body>
<h1>rolltape watch</h1>
${items || "<p>Rendering…</p>"}
<script>
let seen = ${getVersion()};
setInterval(async () => {
  try {
    const data = await (await fetch("/version")).json();
    if (data.version !== seen) location.reload();
  } catch {}
}, 600);
</script>
</body></html>`);
  });
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
