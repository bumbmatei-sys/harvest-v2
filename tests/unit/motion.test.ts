import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from "../../src/lib/motion";

// U01-08: one place decides whether the person wants less motion.
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});

describe("reduced motion", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reads the system setting from the shared query", () => {
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: query === REDUCED_MOTION_QUERY }) });
    expect(prefersReducedMotion()).toBe(true);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
  it("is the only place in the app that writes the query out", () => {
    const writes = files("src").filter((path) => !path.endsWith("src/lib/motion.ts") && !path.endsWith("src/lib/ui-provenance.ts") && readFileSync(path, "utf8").includes("(prefers-reduced-motion"));
    expect(writes).toEqual([]);
  });
  it("wraps the app in one MotionConfig that follows the setting", () => {
    expect(readFileSync("src/components/motion-provider.tsx", "utf8")).toContain('reducedMotion="user"');
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain("<MotionProvider>");
  });
});
