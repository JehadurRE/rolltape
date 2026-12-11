#!/usr/bin/env node
import { startStdioServer } from "./index.js";
import type { RenderRequest, RenderResult } from "./types.js";

const specifier = "rolltape";

async function main(): Promise<void> {
  try {
    const loaded = (await import(specifier)) as {
      renderTape?: (request: RenderRequest) => Promise<RenderResult>;
    };
    if (typeof loaded.renderTape === "function") {
      await startStdioServer({ render: loaded.renderTape });
      return;
    }
  } catch {
    // `rolltape mcp` injects the renderer. This bin still serves check, init, and directives.
  }
  await startStdioServer();
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
