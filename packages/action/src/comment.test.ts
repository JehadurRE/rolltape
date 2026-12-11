import { describe, expect, it } from "vitest";
import { COMMENT_MARKER, formatPullRequestComment, githubRawUrl, type DemoRow } from "./comment.js";

const changed: DemoRow = {
  label: "docs/hero.gif",
  tape: "examples/hero.tape",
  status: "changed",
  ratio: 0.124,
  method: "pixels",
  bytes: 120_000,
  durationMs: 2000,
  beforeUrl: "https://github.com/JehadurRE/rolltape/raw/main/docs/hero.gif",
};

const same: DemoRow = {
  label: "docs/hero.png",
  tape: "examples/hero.tape",
  status: "unchanged",
  ratio: 0,
  method: "hash",
  bytes: 4096,
  durationMs: 2000,
};

describe("pull request comment", () => {
  it("starts with the idempotent marker and shows a before/after table when demos change", () => {
    const body = formatPullRequestComment({
      sha: "abcdef1234567890",
      threshold: 0.001,
      rows: [changed, same],
      failures: [],
      artifactUrl: "https://github.com/JehadurRE/rolltape/actions/runs/1",
      artifactName: "rolltape",
    });
    expect(body.startsWith(`${COMMENT_MARKER}\n`)).toBe(true);
    expect(body.split(COMMENT_MARKER)).toHaveLength(2);
    expect(body).toContain("`abcdef1`");
    expect(body).toContain("1 changed");
    expect(body).toContain("| Demo | Status | Diff | Size | Duration |");
    expect(body).toContain("12.4% of pixels");
    expect(body).toContain("### Before and after");
    expect(body).toContain("![docs/hero.gif before](https://github.com/JehadurRE/rolltape/raw/main/docs/hero.gif)");
    expect(body).toContain("[rolltape artifact](https://github.com/JehadurRE/rolltape/actions/runs/1)");
    const again = formatPullRequestComment({
      sha: "abcdef1234567890",
      threshold: 0.001,
      rows: [same, changed],
      failures: [],
      artifactUrl: "https://github.com/JehadurRE/rolltape/actions/runs/1",
      artifactName: "rolltape",
    });
    expect(again).toBe(body);
  });

  it("omits the comparison table when nothing changed", () => {
    const body = formatPullRequestComment({ threshold: 0.001, rows: [same], failures: [] });
    expect(body).toContain("No demo changed past the 0.1% threshold.");
    expect(body).not.toContain("### Before and after");
    expect(body).toContain("identical");
  });

  it("escapes table cells and builds a raw GitHub url", () => {
    const body = formatPullRequestComment({
      threshold: 0.001,
      rows: [{ ...changed, label: "a|b.gif", beforeUrl: undefined, method: "hash", ratio: 1 }],
      failures: ["bad.tape: line 1\nsecond"],
    });
    expect(body).toContain("`a\\|b.gif`");
    expect(body).toContain("bad.tape: line 1 second");
    expect(body).toContain("bytes changed");
    expect(githubRawUrl("JehadurRE", "rolltape", "feature/demo", "docs/my demo.gif")).toBe(
      "https://github.com/JehadurRE/rolltape/raw/feature/demo/docs/my%20demo.gif",
    );
  });
});
