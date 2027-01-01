import { describe, expect, it } from "vitest";
import { taskPercent } from "../../src/lib/campaigns";

describe("taskPercent", () => {
  it("matches Project Overview completion rounding across task counts", () => {
    expect(taskPercent(3, 3)).toBe(100);
    expect(taskPercent(1, 4)).toBe(25);
    expect(taskPercent(1, 3)).toBe(33);
    expect(taskPercent(2, 3)).toBe(67);
    expect(taskPercent(0, 3)).toBe(0);
  });

  it("returns null when a project has no tasks so no misleading 0% is shown", () => {
    expect(taskPercent(0, 0)).toBeNull();
  });
});
