import { describe, expect, it } from "vitest";
import { favoritesInput } from "../../src/lib/home-layout-input";

describe("the Home's saves to /home-layout/favorites", () => {
  it("accepts pins, folded groups or both, and nothing else", () => {
    expect(favoritesInput.safeParse({ favorites: ["people"] }).success).toBe(true);
    expect(favoritesInput.safeParse({ collapsedGroups: ["myWork", "pinned"] }).success).toBe(true);
    expect(favoritesInput.safeParse({ favorites: [], collapsedGroups: [] }).success).toBe(true);
    expect(favoritesInput.safeParse({}).success).toBe(false);
    expect(favoritesInput.safeParse({ collapsedGroups: ["notAGroup"] }).success).toBe(false);
    expect(favoritesInput.safeParse({ collapsedGroups: ["myWork", "myWork"] }).success).toBe(false);
    expect(favoritesInput.safeParse({ favorites: ["people"], order: [] }).success).toBe(false);
  });
});
