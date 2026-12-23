import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { chipTap } from "@/components/discover/discover-chips";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);

describe("a tap on a button chip", () => {
  it("runs the choice only when the chip is not already chosen, unless the tap switches it off", () => {
    const onSelect = vi.fn();
    expect(chipTap({ active: false, onSelect })).toBe(onSelect);
    expect(chipTap({ active: true, onSelect })).toBeUndefined();
    expect(chipTap({ active: true, removable: true, onSelect })).toBe(onSelect);
  });
  // A chip written as always active is there to be tapped away, so it must say so or the tap would do nothing.
  it("marks every always-chosen chip as removable", () => {
    const found = files("src").filter((file) => /\b(?:ChipRow|FilterChip|Chip)\b/.test(readFileSync(file, "utf8")))
      .flatMap((file) => [...readFileSync(file, "utf8").matchAll(/\bactive: true\b(?!, removable: true)/g)].map(() => file));
    expect(found).toEqual([]);
  });
});
