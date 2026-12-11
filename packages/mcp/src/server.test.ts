import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { COMMANDS, parseTape, SET_KEYS, validateTape } from "@rolltape/core";
import { describe, expect, it } from "vitest";
import { listDirectives } from "./directives.js";
import { createRolltapeServer } from "./server.js";
import type { RenderRequest, RenderResult, RolltapeMcpDeps } from "./types.js";

async function withClient(deps: RolltapeMcpDeps, run: (client: Client) => Promise<void>): Promise<void> {
  const server = createRolltapeServer(deps);
  const client = new Client({ name: "rolltape-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  try {
    await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

function textOf(result: { content?: unknown }): string {
  const content = result.content;
  if (!Array.isArray(content)) throw new Error("tool response has no content");
  const first = content[0] as { type?: string; text?: string } | undefined;
  if (!first || first.type !== "text" || typeof first.text !== "string") throw new Error("tool response has no text");
  return first.text;
}

describe("mcp directives", () => {
  it("documents every command and setting with a parseable example", () => {
    const catalog = listDirectives();
    expect(catalog.commands.map((command) => command.name)).toEqual([...COMMANDS]);
    expect(catalog.settings.map((setting) => setting.key)).toEqual([...SET_KEYS]);
    for (const command of catalog.commands) {
      expect(command.summary.length).toBeGreaterThan(10);
      expect(() => parseTape(command.example)).not.toThrow();
    }
    for (const setting of catalog.settings) {
      expect(() => parseTape(setting.example)).not.toThrow();
    }
    expect(() => validateTape(parseTape(catalog.example))).not.toThrow();
    expect(catalog.notes.some((note) => note.includes("case-sensitive"))).toBe(true);
  });
});

describe("mcp server", () => {
  it("lists the four rolltape tools", async () => {
    await withClient({}, async (client) => {
      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "rolltape_check",
        "rolltape_init",
        "rolltape_list_directives",
        "rolltape_render",
      ]);
      for (const tool of listed.tools) expect(tool.description?.length ?? 0).toBeGreaterThan(20);
    });
  });

  it("checks inline tape and a file, including diagnostics", async () => {
    await withClient({}, async (client) => {
      const ok = await client.callTool({
        name: "rolltape_check",
        arguments: { tape: 'Output demo.gif\nGoto http://localhost:3000\nClick "Save"\n' },
      });
      const okBody = JSON.parse(textOf(ok)) as { ok: boolean; summary: { width: number; outputs: Array<{ format: string }> } };
      expect(ok.isError).toBeFalsy();
      expect(okBody.ok).toBe(true);
      expect(okBody.summary.width).toBe(1280);
      expect(okBody.summary.outputs[0]?.format).toBe("gif");

      const bad = await client.callTool({
        name: "rolltape_check",
        arguments: { tape: "Set Theme neon\nGoto http://localhost:3000\n" },
      });
      const badBody = JSON.parse(textOf(bad)) as { ok: boolean; diagnostics: Array<{ line: number; column: number; message: string }> };
      expect(bad.isError).toBeFalsy();
      expect(badBody.ok).toBe(false);
      expect(badBody.diagnostics[0]?.line).toBe(1);
      expect(badBody.diagnostics[0]?.message).toContain("Theme");

      const syntax = await client.callTool({ name: "rolltape_check", arguments: { tape: "Click\n" } });
      const syntaxBody = JSON.parse(textOf(syntax)) as { ok: boolean; diagnostics: Array<{ formatted: string }> };
      expect(syntaxBody.ok).toBe(false);
      expect(syntaxBody.diagnostics[0]?.formatted).toContain("^");

      const missing = await client.callTool({ name: "rolltape_check", arguments: {} });
      expect(missing.isError).toBe(true);
      expect(textOf(missing)).toMatch(/tape/);
    });

    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-mcp-"));
    const file = path.join(dir, "demo.tape");
    await writeFile(file, "Goto http://localhost:3000\n");
    await withClient({ cwd: dir }, async (client) => {
      const result = await client.callTool({ name: "rolltape_check", arguments: { path: "demo.tape" } });
      const body = JSON.parse(textOf(result)) as { ok: boolean; file: string };
      expect(body.ok).toBe(true);
      expect(body.file).toBe(file);
    });
  });

  it("inits a tape through the protocol", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-mcp-init-"));
    await withClient({ cwd: dir }, async (client) => {
      const result = await client.callTool({
        name: "rolltape_init",
        arguments: {
          url: "http://127.0.0.1:4174",
          goal: 'Show the launch and click "New project"',
          out: "launch.tape",
          viewport: "960x600",
        },
      });
      const body = JSON.parse(textOf(result)) as { wrote: boolean; path: string; tape: string };
      expect(body.wrote).toBe(true);
      expect(body.path).toBe(path.join(dir, "launch.tape"));
      expect(body.tape).toContain('Click "New project"');
      expect(body.tape).toContain("Set Viewport 960x600");
      expect(() => validateTape(parseTape(body.tape))).not.toThrow();
    });
  });

  it("returns the directive catalog as a tool result", async () => {
    await withClient({}, async (client) => {
      const result = await client.callTool({ name: "rolltape_list_directives", arguments: {} });
      const body = JSON.parse(textOf(result)) as { commands: Array<{ name: string }>; example: string };
      expect(body.commands.map((command) => command.name)).toEqual([...COMMANDS]);
      expect(body.example).toContain("Goto http://localhost:3000");
    });
  });

  it("renders through the injected handler and reports metadata", async () => {
    let seen: RenderRequest | undefined;
    const render = async (request: RenderRequest): Promise<RenderResult> => {
      seen = request;
      return {
        variants: ["default"],
        outputs: [
          {
            file: "demo.gif",
            format: "gif",
            bytes: 1200,
            frames: 24,
            fps: 12,
            width: 800,
            height: 500,
            durationMs: 2000,
            variant: "default",
          },
        ],
      };
    };
    await withClient({ render }, async (client) => {
      const result = await client.callTool({
        name: "rolltape_render",
        arguments: { tape: "Goto http://localhost:3000\n", serve: "npm run dev", format: "gif", variant: ["theme=dark"] },
      });
      const body = JSON.parse(textOf(result)) as RenderResult;
      expect(result.isError).toBeFalsy();
      expect(seen?.serve).toBe("npm run dev");
      expect(seen?.format).toBe("gif");
      expect(seen?.variant).toEqual(["theme=dark"]);
      expect(seen?.file.endsWith("demo.tape")).toBe(true);
      expect(body.outputs[0]).toMatchObject({ format: "gif", bytes: 1200, frames: 24, durationMs: 2000, fps: 12 });
      expect(path.isAbsolute(body.outputs[0]?.file ?? "")).toBe(true);

      const missing = await client.callTool({ name: "rolltape_render", arguments: {} });
      expect(missing.isError).toBe(true);
    });

    await withClient({}, async (client) => {
      const result = await client.callTool({ name: "rolltape_render", arguments: { path: "demo.tape" } });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("rolltape mcp");
    });
  });
});
