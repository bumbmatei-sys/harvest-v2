import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The filled red of delete and cancel buttons is one colour in every theme and mode: its words keep 4.5:1 at rest and under the pointer.
const hex = (value: string) => [...value.slice(1).match(/../g)!].map((part) => parseInt(part, 16));
const light = (rgb: number[]) => rgb.map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test("the words on a filled red button keep their contrast in every theme and mode, also on hover", () => {
  // hover: 88% of the fill mixed with black, as button.tsx states it.
  expect(readFileSync("src/components/ui/button.tsx", "utf8")).toContain("color-mix(in_srgb,var(--danger-fill)_88%,black)");
  const themes = [...readFileSync("src/lib/theme-registry.ts", "utf8").matchAll(/"--danger-fill": "(#[0-9a-f]{6})",\s+"--danger-fill-foreground": "(#[0-9a-f]{6})"/g)];
  expect(themes.length).toBeGreaterThan(1);
  for (const [, fill, words] of themes) {
    expect(contrast(hex(words!), hex(fill!))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex(words!), hex(fill!).map((v) => v * 0.88))).toBeGreaterThanOrEqual(4.5);
  }
});
