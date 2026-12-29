import { describe, expect, it } from "vitest";
import {
  DEFAULT_E2E_DIR,
  DEFAULT_TIMINGS_PATH,
  discoverE2ESpecs,
  isPhase0AuditOnly,
  loadShardTimings,
  planE2EShards,
} from "../../scripts/e2e-shard-plan";
import { checkShardParity } from "../../scripts/check-e2e-parity";

describe("e2e-shard-plan", () => {
  const timingsFile = loadShardTimings(DEFAULT_TIMINGS_PATH);
  const { shardedSpecs, excludedAuditFiles } = discoverE2ESpecs(DEFAULT_E2E_DIR);

  it("loads valid real CI timings metadata", () => {
    expect(timingsFile.sourceRun).toBe("52500113130");
    expect(timingsFile.defaultWeightMs).toBeGreaterThan(0);
    expect(Object.keys(timingsFile.timings).length).toBeGreaterThan(400);
  });

  it("excludes only pure @phase0-audit files from the main shard pool", () => {
    expect(excludedAuditFiles).toEqual(["tests/e2e/phase0-audit.spec.ts"]);
    expect(shardedSpecs).not.toContain("tests/e2e/phase0-audit.spec.ts");
  });

  it("protects mixed files that contain both @phase0-audit and non-audit tests", () => {
    const pureAudit = `
      import { test } from "./helpers/test";
      test.describe("phase 0 audit", { tag: "@phase0-audit" }, () => {
        test("a", async () => {});
      });
    `;
    const mixedBefore = `
      import { test } from "./helpers/test";
      test("regular test before", async () => {});
      test.describe("phase 0 audit", { tag: "@phase0-audit" }, () => {
        test("a", async () => {});
      });
    `;
    const mixedAfter = `
      import { test } from "./helpers/test";
      test.describe("phase 0 audit", { tag: "@phase0-audit" }, () => {
        test("a", async () => {});
      });
      test("regular test after", async () => {});
    `;
    expect(isPhase0AuditOnly(pureAudit)).toBe(true);
    expect(isPhase0AuditOnly(mixedBefore)).toBe(false);
    expect(isPhase0AuditOnly(mixedAfter)).toBe(false);
  });

  it("is strictly deterministic across repeated runs and shuffled input order", () => {
    const reversed = [...shardedSpecs].reverse();
    const a = planE2EShards(shardedSpecs, timingsFile.timings, 12, {
      defaultWeightMs: timingsFile.defaultWeightMs,
    });
    const b = planE2EShards(reversed, timingsFile.timings, 12, {
      defaultWeightMs: timingsFile.defaultWeightMs,
    });
    expect(a.shards).toEqual(b.shards);
    expect(a.totalsMs).toEqual(b.totalsMs);
  });

  it("includes unknown/new/renamed specs using the conservative fallback weight", () => {
    const newSpec = "tests/e2e/brand-new-wave5-feature.spec.ts";
    const plan = planE2EShards([...shardedSpecs, newSpec], timingsFile.timings, 12, {
      defaultWeightMs: timingsFile.defaultWeightMs,
    });
    expect(plan.unknownFiles).toContain(newSpec);
    const occurrences = plan.shards.flat().filter((s) => s === newSpec);
    expect(occurrences).toHaveLength(1);
    const parity = checkShardParity([...shardedSpecs, newSpec], plan.shards);
    expect(parity.ok).toBe(true);
  });

  it("maintains exact parity, zero duplicates, and low skew for N = 8, 12, 14, 16", () => {
    for (const n of [8, 12, 14, 16]) {
      const plan = planE2EShards(shardedSpecs, timingsFile.timings, n, {
        defaultWeightMs: timingsFile.defaultWeightMs,
        excludedAuditFiles,
      });
      const parity = checkShardParity(shardedSpecs, plan.shards);
      expect(parity.ok).toBe(true);
      expect(parity.missing).toEqual([]);
      expect(parity.duplicates).toEqual([]);
      expect(parity.extra).toEqual([]);
      expect(parity.emptyShards).toEqual([]);
      expect(plan.skew).toBeLessThan(1.05);
    }
  });

  it("fails closed when a spec is missing, duplicated, or extra", () => {
    const expected = ["tests/e2e/a.spec.ts", "tests/e2e/b.spec.ts", "tests/e2e/c.spec.ts"];
    expect(checkShardParity(expected, [["tests/e2e/a.spec.ts"], ["tests/e2e/b.spec.ts"]]).missing).toEqual([
      "tests/e2e/c.spec.ts",
    ]);
    expect(
      checkShardParity(expected, [
        ["tests/e2e/a.spec.ts", "tests/e2e/b.spec.ts"],
        ["tests/e2e/b.spec.ts", "tests/e2e/c.spec.ts"],
      ]).duplicates,
    ).toEqual(["tests/e2e/b.spec.ts"]);
    expect(
      checkShardParity(expected, [
        ["tests/e2e/a.spec.ts", "tests/e2e/b.spec.ts"],
        ["tests/e2e/c.spec.ts", "tests/e2e/ghost.spec.ts"],
      ]).extra,
    ).toEqual(["tests/e2e/ghost.spec.ts"]);
  });
});
