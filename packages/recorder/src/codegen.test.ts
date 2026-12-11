import { describe, expect, it } from "vitest";
import { eventsToTape } from "./codegen.js";

describe("eventsToTape", () => {
  it("coalesces typing and keeps selector order", () => {
    const tape = eventsToTape("https://example.com", [
      { type: "click", atom: '"New project"' },
      { type: "input", atom: "#project-name", value: "A" },
      { type: "input", atom: "#project-name", value: "Ac" },
      { type: "input", atom: "#project-name", value: "Acme" },
      { type: "key", key: "Enter" },
    ]);
    expect(tape).toContain("Goto https://example.com");
    expect(tape).toContain('Click "New project"');
    expect(tape).toContain('Type #project-name "Acme" 30ms');
    expect(tape).toContain("Key Enter");
    expect(tape).not.toContain('Type #project-name "A"');
  });
});
