import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { formatTapeError, formatTapeIssues, TapeError, TapeValidationError } from "@rolltape/core";
import { z } from "zod";
import { checkTape } from "./check.js";
import { listDirectives } from "./directives.js";
import { initTape } from "./init.js";
import type { RenderRequest, RenderResult, RolltapeMcpDeps } from "./types.js";

const themeSchema = z.enum(["light", "dark", "both"]);

function toolJson(payload: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }] };
}

function toolError(message: string) {
  return { isError: true as const, content: [{ type: "text" as const, text: message }] };
}

function failureText(error: unknown): string {
  if (error instanceof TapeValidationError) return formatTapeIssues(error);
  if (error instanceof TapeError) return formatTapeError(error);
  return error instanceof Error ? error.message : String(error);
}

export function createRolltapeServer(deps: RolltapeMcpDeps = {}): McpServer {
  const server = new McpServer({ name: "rolltape", version: "0.5.0" });
  const cwd = deps.cwd ?? process.cwd();

  server.registerTool(
    "rolltape_check",
    {
      title: "Check a tape",
      description:
        "Validate a .tape script. Pass inline source as tape, or a file path as path. Returns ok and a summary, or diagnostics with line, column, and a caret. An invalid tape is not a tool error: read diagnostics and edit the script. Commands are case-sensitive.",
      inputSchema: {
        tape: z.string().optional().describe("Inline .tape source."),
        path: z.string().optional().describe("Path to a .tape file. Resolved from the workspace."),
        allowOutsidePaths: z
          .boolean()
          .optional()
          .describe("Allow Upload/Mock/MockHar/Set Font paths outside the tape directory. Trusted local use only."),
      },
    },
    async (args) => {
      try {
        return toolJson(await checkTape({ tape: args.tape, path: args.path, cwd, allowOutsidePaths: args.allowOutsidePaths }));
      } catch (error) {
        return toolError(failureText(error));
      }
    },
  );

  server.registerTool(
    "rolltape_init",
    {
      title: "Generate a tape",
      description:
        'Generate a validated .tape for a URL and an optional goal. Quote UI labels in the goal, for example: click "New project" and type "Acme" into "#name". matrix accepts Variant syntax such as "theme=light,dark locale=en,bn". Set out to write the file. Omit out to only return the source.',
      inputSchema: {
        url: z.string().describe("http(s) or file URL the demo opens."),
        goal: z.string().optional().describe("What the demo should show, in one sentence."),
        out: z.string().optional().describe("Where to write the .tape file."),
        theme: themeSchema.optional().describe("light, dark, or both. Ignored when matrix sets theme."),
        viewport: z.string().optional().describe("Viewport, for example 1280x800."),
        locale: z.string().optional().describe("BCP 47 locale, for example en or bn."),
        matrix: z.string().optional().describe('Variant axes, for example "theme=light,dark locale=en,bn".'),
        force: z.boolean().optional().describe("Overwrite out when it already exists."),
      },
    },
    async (args) => {
      try {
        return toolJson(
          await initTape({
            url: args.url,
            goal: args.goal,
            out: args.out,
            theme: args.theme,
            viewport: args.viewport,
            locale: args.locale,
            matrix: args.matrix,
            force: args.force,
            cwd,
          }),
        );
      } catch (error) {
        return toolError(failureText(error));
      }
    },
  );

  server.registerTool(
    "rolltape_render",
    {
      title: "Render a tape",
      description:
        "Render a .tape script and return output file paths, byte sizes, frame counts, fps, dimensions, and duration. Pass path or inline tape. Rendering launches a browser and ffmpeg. Use rolltape_check first.",
      inputSchema: {
        path: z.string().optional().describe("Path to a .tape file."),
        tape: z.string().optional().describe("Inline .tape source. Written to a temp file for the render."),
        serve: z.string().optional().describe('Dev server command, for example "npm run dev".'),
        outDir: z.string().optional().describe("Directory for rendered files."),
        format: z.string().optional().describe("Override outputs, for example gif,png."),
        variant: z.array(z.string()).optional().describe('Limit the matrix, for example ["theme=dark","locale=bn"].'),
        noCache: z.boolean().optional().describe("Record again even if the raw capture is cached."),
        allowOutsidePaths: z
          .boolean()
          .optional()
          .describe("Allow Upload/Mock/MockHar/Set Font paths outside the tape directory. Trusted local use only."),
      },
    },
    async (args) => {
      if (!deps.render) {
        return toolError("Rendering is not configured. Launch the server with `rolltape mcp`.");
      }
      const inline = args.tape?.trim();
      const filePath = args.path?.trim();
      if (!inline && !filePath) return toolError("Pass tape (inline source) or path (a .tape file).");
      let scratch: string | undefined;
      try {
        let file: string;
        if (inline) {
          scratch = await mkdtemp(path.join(tmpdir(), "rolltape-mcp-"));
          file = path.join(scratch, "demo.tape");
          await writeFile(file, args.tape ?? "");
        } else {
          file = path.resolve(cwd, filePath!);
        }
        const request: RenderRequest = { file };
        if (args.serve) request.serve = args.serve;
        if (args.outDir) request.outDir = path.resolve(cwd, args.outDir);
        if (args.format) request.format = args.format;
        if (args.variant && args.variant.length > 0) request.variant = args.variant;
        if (args.noCache) request.noCache = true;
        if (args.allowOutsidePaths) request.allowOutsidePaths = true;
        const summary = await deps.render(request);
        const result: RenderResult = {
          outputs: summary.outputs.map((output) => ({
            ...output,
            file: path.resolve(output.file),
          })),
          variants: summary.variants ?? [],
        };
        return toolJson(result);
      } catch (error) {
        return toolError(failureText(error));
      } finally {
        if (scratch) await rm(scratch, { recursive: true, force: true });
      }
    },
  );

  server.registerTool(
    "rolltape_list_directives",
    {
      title: "List tape directives",
      description:
        "Return the .tape DSL: commands, Set keys, defaults, and a valid example. Read this before writing a script so the first version parses. Commands and Set keys are case-sensitive.",
      inputSchema: {},
    },
    async () => toolJson(listDirectives()),
  );

  return server;
}

export async function startStdioServer(deps: RolltapeMcpDeps = {}): Promise<void> {
  const server = createRolltapeServer(deps);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
