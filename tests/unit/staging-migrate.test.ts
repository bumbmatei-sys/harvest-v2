import { describe, expect, it } from "vitest";
import { Stop, resolveTarget, stagingTarget } from "../../scripts/lib/staging-migrate";

describe("staging-migrate resolveTarget", () => {
  it("returns the default staging baseline when no baseline flags are provided", () => {
    expect(resolveTarget([])).toBe(stagingTarget);
    expect(resolveTarget(["--rehearse"])).toBe(stagingTarget);
    expect(resolveTarget(["--apply"])).toBe(stagingTarget);
    expect(stagingTarget.rows).toBe(248);
    expect(stagingTarget.lastWhen).toBe(1797679399379);
  });

  it("accepts a valid custom pair and preserves host/database/owner/branch", () => {
    const custom = resolveTarget(["--expected-rows=428", "--expected-last-when=1800000000000", "--rehearse"]);
    expect(custom).toEqual({
      ...stagingTarget,
      rows: 428,
      lastWhen: 1800000000000,
    });
  });

  it("rejects partial flags fail-closed", () => {
    expect(() => resolveTarget(["--expected-rows=428"])).toThrow(Stop);
    expect(() => resolveTarget(["--expected-last-when=1800000000000"])).toThrow(Stop);
  });

  it("rejects duplicate flags fail-closed", () => {
    expect(() => resolveTarget(["--expected-rows=428", "--expected-rows=429", "--expected-last-when=1800000000000"])).toThrow(Stop);
    expect(() => resolveTarget(["--expected-rows=428", "--expected-last-when=1800000000000", "--expected-last-when=1800000000001"])).toThrow(Stop);
  });

  it("rejects malformed or non-positive integer flags fail-closed", () => {
    const badValues = ["", "0", "-5", "428.5", "0428", "abc", "428abc", "9007199254740992"];
    for (const value of badValues) {
      expect(() => resolveTarget([`--expected-rows=${value}`, "--expected-last-when=1800000000000"])).toThrow(Stop);
      expect(() => resolveTarget(["--expected-rows=428", `--expected-last-when=${value}`])).toThrow(Stop);
    }
    expect(() => resolveTarget(["--expected-rows", "428", "--expected-last-when=1800000000000"])).toThrow(Stop);
    expect(() => resolveTarget(["--expected-rows=428", "--expected-last-when", "1800000000000"])).toThrow(Stop);
  });
});
