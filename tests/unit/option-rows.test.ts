import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Founder, 22 Dec 2026: every option row is separate chips (src/components/ui/chip-look.ts). A joined box or segmented strip of options must not come back.
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx$/.test(entry.name) ? [join(dir, entry.name)] : []);
const read = (file: string) => readFileSync(file, "utf8");

/** A padded muted or bordered track around options, a button group of pressed buttons, or an item squared off against its neighbour. */
const joined = [
  /(?:flex|grid)[^"'`]*\brounded-(?:md|lg|full)\b[^"'`]*\bbg-muted\b[^"'`]*\bp-(?:\[3px\]|0\.5|1)(?![\w.])/,
  /\bbg-muted\b[^"'`]*\bp-(?:\[3px\]|0\.5|1)\b[^"'`]*\binline-flex\b/,
  /\brounded-(?:md|lg|full) border bg-card p-1\b/,
  /<ButtonGroup\b(?:(?!<\/ButtonGroup>)[\s\S]){0,900}?aria-pressed/,
  /<ToggleGroupItem\b[^>]*\brounded-(?:none|s-none|e-none|l-none|r-none)\b/,
];

it("draws no joined option row anywhere", () => {
  // One named exception: the Month / Year switch of the pricing screens, drawn joined in the founder's approved drawing of 24 December 2026.
  const approved = [join("src", "components", "plan", "plan-price.tsx")];
  const found = files("src").filter((file) => !file.startsWith(join("src", "components", "ui")) && !approved.includes(file)).flatMap((file) => joined.filter((pattern) => pattern.test(read(file))).map((pattern) => `${file}: ${pattern.source.slice(0, 40)}`));
  expect(found).toEqual([]);
});

it("keeps the shared tabs and toggle groups apart", () => {
  const toggle = read("src/components/ui/toggle-group.tsx"), tabs = read("src/components/ui/tabs.tsx");
  // A caller asking for no spacing still gets a gap, and no shared piece squares off inner corners or boxes a row.
  expect(toggle).toContain("Math.max(spacing, 1.5)");
  expect(`${toggle}\n${tabs}`).not.toMatch(/rounded-none|first:rounded|last:rounded|bg-muted p-/);
});
