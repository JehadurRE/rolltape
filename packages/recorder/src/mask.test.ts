import { describe, expect, it } from "vitest";
import { containsSensitive, findSensitiveMatches } from "./mask.js";

describe("PII patterns", () => {
  it("finds emails and common API key shapes", () => {
    expect(findSensitiveMatches("ping ada@example.com today")[0]).toMatchObject({
      kind: "email",
      value: "ada@example.com",
    });
    expect(findSensitiveMatches("sk-liveSecretKey123456")[0]?.kind).toBe("openai");
    expect(findSensitiveMatches("ghp_abcdefghijklmnopqrstuvwxyz")[0]?.kind).toBe("github");
    expect(findSensitiveMatches("github_pat_abcDEF1234567890zzzz")[0]?.kind).toBe("github_pat");
    expect(findSensitiveMatches("AIzaSyA1234567890abcdefghij")[0]?.kind).toBe("google");
    expect(findSensitiveMatches("xoxb-1234567890-abcdef")[0]?.kind).toBe("slack");
    expect(findSensitiveMatches("AKIAIOSFODNN7EXAMPLE")[0]?.kind).toBe("aws");
    expect(findSensitiveMatches("glpat-abcDEFghiJKL123")[0]?.kind).toBe("gitlab");
    expect(findSensitiveMatches("sk_live_51HabcDEFghijk123")[0]?.kind).toBe("stripe");
    expect(findSensitiveMatches("npm_1234567890abcdefghijABCD")[0]?.kind).toBe("npm");
  });

  it("does not flag ordinary prose", () => {
    expect(containsSensitive("Charts update live")).toBe(false);
    expect(findSensitiveMatches("sk-short")).toEqual([]);
  });

  it("keeps non-overlapping matches in order", () => {
    const matches = findSensitiveMatches("ada@example.com and ghp_abcdefghijklmnopqrstuvwxyz");
    expect(matches.map((match) => match.kind)).toEqual(["email", "github"]);
    expect(matches[1]!.start).toBeGreaterThan(matches[0]!.end - 1);
  });
});
