import path from "node:path";
import { describe, expect, it } from "vitest";
import { planTapeOutputs } from "./plan.js";

describe("planned outputs", () => {
  it("suffixes every light/dark and locale combination into the out directory", () => {
    const source = `Output examples/variants/out/launch.gif
Set Viewport 960x600
Variant theme=light,dark locale=en,bn
Goto http://127.0.0.1:4174
`;
    const planned = planTapeOutputs(source, "/repo/examples/variants/launch.tape", "/repo/rolltape-out", "/repo");
    expect(planned.map((item) => path.basename(item.rendered)).sort()).toEqual([
      "launch-dark-bn.gif",
      "launch-dark-en.gif",
      "launch-light-bn.gif",
      "launch-light-en.gif",
    ]);
    expect(planned.find((item) => item.variant === "theme=light locale=bn")?.declared).toBe(
      "/repo/examples/variants/out/launch-light-bn.gif",
    );
  });
});
