#!/usr/bin/env node
import { existsSync, realpathSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Command, CommanderError } from "commander";
import pc from "picocolors";
import { expandVariants, formatTapeError, formatTapeIssues, parseBytes, parseTape, TapeError, TapeValidationError, validateTape } from "@rolltape/core";
import { assertTapeFiles, recordToTape } from "@rolltape/recorder";
import { colorSchemeLog, formatByteSize, renderTape } from "./render.js";
import { watchTape } from "./watch.js";
import { TEMPLATE_FIXTURES, TEMPLATE_NAMES, TEMPLATES, isTemplateName } from "./template.js";

let keepAlive = false;

export async function runCli(argv: string[]): Promise<number> {
  const program = buildProgram();
  try {
    await program.parseAsync(argv, { from: "user" });
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode;
    printError(error);
    return 1;
  }
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name("rolltape")
    .description("VHS for web apps. Write a short .tape, get a polished product demo.")
    .version("0.7.0")
    .showHelpAfterError()
    .exitOverride();

  program
    .command("check")
    .description("Validate .tape syntax and options")
    .argument("<file>", "tape file")
    .option("--allow-outside-paths", "allow Upload/Mock/MockHar/Set Font/Audio/Compare paths outside the tape directory (trusted local use)")
    .action(async (file: string, opts: { allowOutsidePaths?: boolean }) => {
      const summary = await checkFile(file, { allowOutsidePaths: opts.allowOutsidePaths });
      console.log(`${pc.green("ok")}  ${path.resolve(file)}`);
      console.log(`    ${summary}`);
    });

  program
    .command("init")
    .description("Generate a starter demo.tape")
    .option("--template <name>", `starter template: ${TEMPLATE_NAMES.join(", ")}`, "basic")
    .option("-o, --out <file>", "where to write the tape", "demo.tape")
    .option("-f, --force", "overwrite an existing file")
    .action(async (opts: { template: string; out: string; force?: boolean }) => {
      if (!isTemplateName(opts.template)) {
        throw new Error(
          `unknown template '${opts.template}'. Use one of: ${TEMPLATE_NAMES.join(", ")}.`,
        );
      }
      const destination = path.resolve(opts.out);
      if (existsSync(destination) && !opts.force) {
        throw new Error(`${destination} already exists. Pass --force to overwrite it.`);
      }
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, TEMPLATES[opts.template]);
      console.log(`${pc.green("wrote")}  ${path.relative(process.cwd(), destination)}  (${opts.template} template)`);
      const fixture = TEMPLATE_FIXTURES[opts.template];
      if (fixture) {
        const fixturePath = path.join(path.dirname(destination), fixture.file);
        if (!existsSync(fixturePath) || opts.force) {
          await writeFile(fixturePath, fixture.content);
          console.log(`${pc.green("wrote")}  ${path.relative(process.cwd(), fixturePath)}`);
        }
      }
      console.log(`    next: rolltape ${path.relative(process.cwd(), destination)} --serve "npm run dev"`);
    });

  program
    .command("record")
    .description("Launch a browser and write clicks and typing to a .tape file")
    .argument("<url>", "page to record")
    .requiredOption("-o, --out <file>", "tape file to write")
    .option("--headless", "record without showing the browser")
    .option("--width <px>", "viewport width (200-3840)", "1280")
    .option("--height <px>", "viewport height (200-2160)", "800")
    .action(async (url: string, opts: { out: string; headless?: boolean; width: string; height: string }) => {
      if (!/^https?:/i.test(url) && !url.startsWith("file:")) {
        throw new Error("record needs an http(s) or file URL.");
      }
      const width = Number(opts.width);
      const height = Number(opts.height);
      if (!Number.isInteger(width) || width < 200 || width > 3840) {
        throw new Error(`--width must be an integer from 200 to 3840. Got '${opts.width}'.`);
      }
      if (!Number.isInteger(height) || height < 200 || height > 2160) {
        throw new Error(`--height must be an integer from 200 to 2160. Got '${opts.height}'.`);
      }
      console.log(`${pc.cyan("record")}  ${url}`);
      if (!opts.headless) console.log("    close the browser window when you are done.");
      const tape = await recordToTape({
        url,
        output: path.resolve(opts.out),
        headless: Boolean(opts.headless),
        width,
        height,
      });
      const lines = tape.split("\n").filter((line) => line.startsWith("Click") || line.startsWith("Type") || line.startsWith("Key")).length;
      console.log(`${pc.green("wrote")}  ${path.resolve(opts.out)}  (${lines} actions)`);
    });

  program
    .command("mcp")
    .description("Start the rolltape MCP server on stdio")
    .action(async () => {
      const { startStdioServer } = await import("@rolltape/mcp");
      await startStdioServer({ render: renderTape });
      keepAlive = true;
    });

  program
    .command("run", { isDefault: true })
    .description("Render a .tape file to GIF, MP4, WebM, WebP, PNG, APNG, SRT/VTT sidecars, and an interactive HTML player")
    .argument("<file>", "tape file")
    .option("--serve <cmd>", "start a local server, record, then stop it")
    .option("--out <dir>", "directory for rendered files")
    .option("--format <list>", "override outputs, for example gif,mp4,webm,webp,png,apng,srt,vtt,html")
    .option("--max-size <size>", "GIF size budget, for example 2MB (overrides Set MaxSize)")
    .option("--no-cache", "re-record even when the raw capture is cached")
    .option("--allow-outside-paths", "allow Upload/Mock/MockHar/Set Font/Audio/Compare paths outside the tape directory (trusted local use)")
    .option("--variant <pair...>", "render one matrix cell, for example theme=dark")
    .option("--verbose", "print capture and composite progress")
    .option("--cues <file>", "write exported Cue/Chapter/action/event timestamps (ms) as JSON for narration alignment")
    .option("--watch", "re-render whenever the tape changes, and serve a preview of the latest output")
    .option("--watch-port <port>", "preview port for --watch (0 picks a free port)", "4317")
    .action(async (file: string, opts: {
      serve?: string;
      out?: string;
      format?: string;
      maxSize?: string;
      cache?: boolean;
      allowOutsidePaths?: boolean;
      variant?: string[];
      verbose?: boolean;
      watch?: boolean;
      watchPort?: string;
      cues?: string;
    }) => {
      console.log(`${pc.cyan("rolltape")}  ${file}`);
      let maxSize: number | undefined;
      if (opts.maxSize !== undefined) {
        const parsed = parseBytes(opts.maxSize);
        if (parsed === null || parsed < 50_000 || parsed > 50 * 1024 * 1024) {
          throw new Error(`--max-size must look like 2MB and be between 50KB and 50MB. Got '${opts.maxSize}'.`);
        }
        maxSize = parsed;
      }
      const render = () =>
        renderTape({
          file,
          serve: opts.serve,
          outDir: opts.out,
          format: opts.format,
          maxSize,
          noCache: opts.cache === false,
          allowOutsidePaths: opts.allowOutsidePaths,
          variant: opts.variant,
          verbose: opts.verbose,
          cuesFile: opts.cues,
          log: (message) => {
            // The effective browser color scheme is always logged, so a
            // neutral page under a dark frame is never a surprise.
            if (opts.verbose || message.startsWith("color scheme:")) {
              console.log(`${pc.dim("·")} ${message}`);
            }
          },
        });
      const report = (summary: Awaited<ReturnType<typeof renderTape>>) => {
        for (const output of summary.outputs) {
          const budget = output.withinBudget === false ? pc.yellow(" over MaxGifSize") : "";
          console.log(`${pc.green("wrote")}  ${output.file}  ${pc.dim(formatByteSize(output.bytes))}${budget}`);
        }
        for (const cueFile of summary.cueFiles ?? []) {
          console.log(`${pc.green("wrote")}  ${cueFile}  ${pc.dim("cue timestamps")}`);
        }
        if (summary.fromCache.some(Boolean)) {
          console.log(pc.dim("    raw capture reused from .rolltape/cache"));
        }
      };
      if (!opts.watch) {
        report(await render());
        return;
      }
      const port = Number(opts.watchPort ?? "4317");
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(`--watch-port must be a port number. Got '${opts.watchPort}'.`);
      }
      keepAlive = true;
      const handle = await watchTape({
        file,
        previewPort: port,
        render: async () => {
          const summary = await render();
          report(summary);
          return summary;
        },
        log: (message) => console.log(`${pc.dim("·")} ${message}`),
        onError: (error) => printError(error),
      });
      const stop = () => {
        void handle.close().then(() => process.exit(0));
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      await handle.ready;
    });

  return program;
}

export async function checkFile(
  file: string,
  options: { allowOutsidePaths?: boolean } = {},
): Promise<string> {
  const absolute = path.resolve(file);
  const source = await readFile(absolute, "utf8");
  const doc = parseTape(source, absolute);
  const config = validateTape(doc);
  await assertTapeFiles(config, { allowOutsidePaths: options.allowOutsidePaths });
  const variants = expandVariants(config);
  const outputs = config.outputs.map((output) => `${output.file} (${output.format})`).join(", ");
  return `${doc.statements.length} statements · ${config.width}×${config.height} @${config.scale}x · ${config.fps} fps · ${variants.length} variant${variants.length === 1 ? "" : "s"} · ${colorSchemeLog(config)} · camera ${config.camera ?? "zoom"}${config.attribution ? ` · attribution "${config.attribution}"` : ""} · ${outputs}`;
}

function printError(error: unknown): void {
  if (error instanceof TapeValidationError) {
    console.error(formatTapeIssues(error));
    return;
  }
  if (error instanceof TapeError) {
    console.error(formatTapeError(error));
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error(`${pc.red("error")}  ${message}`);
}

const realOrResolved = (file: string): string => {
  try {
    return realpathSync(file);
  } catch {
    return path.resolve(file);
  }
};

// Resolve symlinks so the check also passes when launched through node_modules/.bin (npx).
export function isCliEntrypoint(argv1: string | undefined, moduleUrl: string): boolean {
  if (!argv1) return false;
  return realOrResolved(argv1) === realOrResolved(fileURLToPath(moduleUrl));
}

if (isCliEntrypoint(process.argv[1], import.meta.url)) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      if (!keepAlive) process.exit(code);
    },
    (error) => {
      printError(error);
      process.exit(1);
    },
  );
}
