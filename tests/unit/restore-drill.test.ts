import { describe, expect, it } from "vitest";
import { agedBranches, differences } from "../../scripts/restore-drill";

const now = new Date("2026-12-31T12:00:00Z");

describe("backup branches", () => {
  it("counts from the moment the data shows and leaves the live branches out", () => {
    const report = agedBranches([
      { name: "prod", created_at: "2025-01-01T00:00:00Z", default: true }, { name: "dev", created_at: "2025-01-01T00:00:00Z" },
      { name: "restore-check", created_at: "2026-12-30T00:00:00Z", parent_timestamp: "2026-11-25T00:00:00Z" },
      { name: "pre-launch-20261220", created_at: "2026-12-30T00:00:00Z" },
      { name: "prod-before-restore-20261101-0930", created_at: "2026-12-31T00:00:00Z" },
      { name: "undated", created_at: "not a date" },
    ], now);
    expect(report.map((branch) => [branch.name, branch.daysLeft])).toEqual([
      ["prod-before-restore-20261101-0930", -30], ["restore-check", -6], ["undated", 0], ["pre-launch-20261220", 19]]);
  });
});

describe("drill differences", () => {
  it("names what changed or is missing on either side", () => {
    expect(differences(new Map([["a", "1"], ["b", "2"], ["c", "3"]]), new Map([["a", "1"], ["b", "9"], ["d", "4"]]))).toEqual([
      { name: "b", source: "2", restored: "9" }, { name: "c", source: "3", restored: "absent" }, { name: "d", source: "absent", restored: "4" }]);
  });
});
