import { describe, expect, it } from "vitest";
import { buildHeader, servedByAnotherBuild, thisBuild } from "@/lib/new-version";

describe("which answers name a newer server", () => {
  const of = (build: string | null, cache?: string) => servedByAnotherBuild(new Headers({ ...(build ? { [buildHeader]: build } : {}), ...(cache ? { "cache-control": cache } : {}) }));
  it("another build on an answer that was not kept", () => {
    expect(of("newer")).toBe(true);
    expect(of("newer", "private, no-store")).toBe(true);
    expect(of("newer", "private, max-age=0, must-revalidate")).toBe(true);
  });
  it("not this build, not an answer without one, not a kept copy", () => {
    expect(of(thisBuild)).toBe(false);
    expect(of(null)).toBe(false);
    expect(of("older", "private, max-age=3600")).toBe(false);
    expect(of("older", "public, immutable")).toBe(false);
  });
});
