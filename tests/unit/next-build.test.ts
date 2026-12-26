import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { buildEnv, GITHUB_BUILD_HEAP_MB, HOSTED_BUILD_HEAP_MB } from "../../scripts/next-build.mjs";

describe("the build's memory limit", () => {
  it("applies on preview builds and in GitHub Actions, with the type check left to its own job", () => {
    // A preview machine has 8 GB; a public GitHub runner 16 GB.
    for (const [host, limit] of [[{ VERCEL: "1" }, HOSTED_BUILD_HEAP_MB], [{ GITHUB_ACTIONS: "true" }, GITHUB_BUILD_HEAP_MB]] as const) {
      expect(buildEnv(host)).toEqual({ ...host, HARVEST_SKIP_BUILD_TYPE_CHECK: "1", NODE_OPTIONS: `--max-old-space-size=${limit}` });
    }
    expect([HOSTED_BUILD_HEAP_MB, GITHUB_BUILD_HEAP_MB]).toEqual([4096, 6144]);
  });
  it("wins over a limit that is already set", () => {
    const { NODE_OPTIONS } = buildEnv({ VERCEL: "1", NODE_OPTIONS: "--max-old-space-size=8192" });
    expect(NODE_OPTIONS).toBe(`--max-old-space-size=8192 --max-old-space-size=${HOSTED_BUILD_HEAP_MB}`);
    const limit = Number(execFileSync(process.execPath, ["-p", "require('node:v8').getHeapStatistics().heap_size_limit / 1048576"], { env: { ...process.env, NODE_OPTIONS }, encoding: "utf8" }));
    expect(limit).toBeGreaterThan(HOSTED_BUILD_HEAP_MB * 0.9);
    expect(limit).toBeLessThan(HOSTED_BUILD_HEAP_MB * 1.2);
  });
  it("changes nothing on a person's own computer", () => {
    const env = { NODE_OPTIONS: "--trace-warnings" };
    expect(buildEnv(env)).toBe(env);
  });
});
