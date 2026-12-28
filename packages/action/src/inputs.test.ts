import path from "node:path";
import { describe, expect, it } from "vitest";
import { ActionInputError, parseActionInputs, splitTapes } from "./inputs.js";

describe("action inputs", () => {
  const workspace = "/work/app";

  it("applies defaults", () => {
    const config = parseActionInputs({}, workspace);
    expect(config.patterns).toEqual(["**/*.tape"]);
    expect(config.outDir).toBe(path.resolve(workspace, "rolltape-out"));
    expect(config.comment).toBe(true);
    expect(config.upload).toBe(true);
    expect(config.artifactName).toBe("rolltape");
    expect(config.threshold).toBe(0.001);
    expect(config.serve).toBeUndefined();
    expect(config.baselineDir).toBeUndefined();
  });

  it("reads GitHub INPUT_ names, multiline tapes, and booleans", () => {
    const config = parseActionInputs(
      {
        INPUT_TAPES: "examples/hero.tape\n# skip\n\nexamples/variants/launch.tape",
        INPUT_SERVE: "npm run dev",
        "INPUT_OUT-DIR": "media",
        INPUT_COMMENT: "false",
        INPUT_UPLOAD: "yes",
        "INPUT_ARTIFACT-NAME": "demo renders",
        INPUT_THRESHOLD: "0",
        INPUT_BASELINE: "baseline",
        INPUT_TOKEN: "ghs_example",
      },
      workspace,
    );
    expect(config.patterns).toEqual(["examples/hero.tape", "examples/variants/launch.tape"]);
    expect(config.serve).toBe("npm run dev");
    expect(config.outDir).toBe(path.resolve(workspace, "media"));
    expect(config.comment).toBe(false);
    expect(config.upload).toBe(true);
    expect(config.artifactName).toBe("demo renders");
    expect(config.threshold).toBe(0);
    expect(config.baselineDir).toBe(path.resolve(workspace, "baseline"));
    expect(config.token).toBe("ghs_example");
  });

  it("rejects an empty tape list, a bad boolean, and a threshold outside 0 to 1", () => {
    expect(() => parseActionInputs({ tapes: "\n# only a comment\n" }, workspace)).toThrow(ActionInputError);
    expect(() => parseActionInputs({ comment: "maybe" }, workspace)).toThrow(/comment/);
    expect(() => parseActionInputs({ threshold: "1.5" }, workspace)).toThrow(/threshold/);
    expect(() => parseActionInputs({ threshold: "nope" }, workspace)).toThrow(/threshold/);
    expect(parseActionInputs({ threshold: "1" }, workspace).threshold).toBe(1);
    expect(splitTapes("a.tape\r\nb.tape")).toEqual(["a.tape", "b.tape"]);
  });

  it("requires an in-workspace out-dir when uploading the artifact", () => {
    expect(() => parseActionInputs({ "out-dir": "." }, workspace)).toThrow(/out-dir/);
    expect(() => parseActionInputs({ "out-dir": "../renders" }, workspace)).toThrow(/out-dir/);
    expect(() => parseActionInputs({ "out-dir": ".." }, workspace)).toThrow(/out-dir/);
    expect(parseActionInputs({ "out-dir": "../renders", upload: "false" }, workspace).upload).toBe(false);
    expect(() => parseActionInputs({ "artifact-name": ".." }, workspace)).toThrow(/artifact-name/);
  });
});
