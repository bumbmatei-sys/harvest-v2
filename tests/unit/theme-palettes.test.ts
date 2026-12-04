import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildThemeRegistry, prototypeTokens, originalPalette, PRIMARY_FILLS } from "../../scripts/themes/build-palettes";
import { sectionAccent, sectionAccentClasses, SECTION_ACCENT_CYCLE } from "../../src/lib/navigation";
import { contrastRatio } from "../../src/lib/theme";
import { BRAND_THEMES, COLOR_MODES, DEFAULT_BRAND_THEME, SECTION_ACCENTS, themeRegistry, themeStyles } from "../../src/lib/theme-registry";

// Themes from Harvest Mobile (founder decision, 3 Dec 2026): Original plus the 12 prototype themes; Harvest gold, Studio and Petrol & Ember are dropped.
const ids = ["original", "terracotta", "sage-garden", "amber-slate", "emerald", "indigo-mono", "amber-hearth", "darkmatter", "meridian-blue", "linen", "honey-glow", "honey-glow-gold", "taranom-emerald-gold"];
/** White on a founder-chosen primary fill meets AA (4.5:1). */
const PRIMARY_FILL_MIN_CONTRAST = 4.5;
const palettes = BRAND_THEMES.flatMap((brand) => COLOR_MODES.map((mode) => ({ brand, mode, palette: themeRegistry[brand][mode] as Record<string, string> })));
/** Every surface harvest-v2 paints text on: page, card, popover, muted/tinted fills, sidebar, active nav, and the soft accent and status fills. */
const painted = (palette: Record<string, string>) => ["--surface", "--surface-card", "--surface-raised", "--surface-sunken", "--surface-tint", "--surface-chip", "--sidebar", "--sidebar-accent", "--sidebar-hover",
  "--accent-primary-soft", ...SECTION_ACCENTS.map((name) => `--accent-${name}-soft`), "--category-green-tint", "--category-amber-tint"].map((token) => [token, palette[token]] as const);
function hue(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return NaN;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe("themes from Harvest Mobile", () => {
  it("lists exactly Original and the 12 prototype themes, with Original the default", () => {
    expect([...BRAND_THEMES]).toEqual(ids);
    expect(DEFAULT_BRAND_THEME).toBe("original");
    expect(themeStyles).toMatch(/^:root, :root\[data-brand-theme="original"\]\[data-theme="light"\]/);
  });
  it("matches the generator output, so nobody hand-edits the registry (run npx tsx scripts/generate-themes.ts)", () => {
    expect(JSON.parse(JSON.stringify(themeRegistry))).toEqual(buildThemeRegistry());
  });
  it.each(palettes)("$brand $mode: body text 7:1 and supporting text 6:1 on every painted surface", ({ brand, mode, palette }) => {
    for (const [token, surface] of painted(palette)) {
      expect(contrastRatio(palette["--text-strong"], surface), `${brand} ${mode} text on ${token}`).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(palette["--text-muted"], surface), `${brand} ${mode} muted on ${token}`).toBeGreaterThanOrEqual(6);
    }
  });
  it.each(palettes)("$brand $mode: section accents, link and status ink at 5.5:1 on every painted surface, fills with a 4.5:1 foreground", ({ brand, mode, palette }) => {
    for (const ink of [...SECTION_ACCENTS.map((name) => `--accent-${name}`), "--brand-color", "--success", "--category-amber-ink", "--destructive"])
      for (const [token, surface] of painted(palette)) expect(contrastRatio(palette[ink], surface), `${brand} ${mode} ${ink} on ${token}`).toBeGreaterThanOrEqual(5.5);
    const chosenFill = PRIMARY_FILLS[brand];
    for (const [fill, foreground] of [["--action-fill", "--action-fill-foreground"], ["--action-hover", "--action-fill-foreground"], ["--brand-color", "--action-foreground"], ["--destructive", "--destructive-foreground"], ["--primary", "--primary-foreground"]])
      expect(contrastRatio(palette[fill], palette[foreground]), `${brand} ${mode} ${fill}`).toBeGreaterThanOrEqual(palette[fill] === chosenFill ? PRIMARY_FILL_MIN_CONTRAST : 4.5);
  });
  it.each(palettes)("$brand $mode: primary fill, ring and first chart series follow the founder's chosen fill, otherwise the theme's own", ({ brand, mode, palette }) => {
    const fill = PRIMARY_FILLS[brand];
    if (fill) {
      expect([palette["--primary"], palette["--primary-foreground"], palette["--action-fill"], palette["--action-fill-foreground"], palette["--ring"]])
        .toEqual([fill, "#ffffff", fill, "#ffffff", fill]);
      // The first chart series is the fill, lifted only as far as the 3:1 series rule needs (Night).
      expect(Math.abs(hue(palette["--chart-1"]) - hue(fill)), `${mode} chart-1 keeps the fill's hue`).toBeLessThan(3);
      expect(Math.abs(hue(palette["--brand-color"]) - hue(fill)), `${mode} link ink keeps the fill's hue`).toBeLessThan(8);
    } else expect([palette["--primary"], palette["--primary-foreground"]], `${brand} ${mode} unchanged`).toEqual([palette["--brand-color"], palette["--action-foreground"]]);
  });
  it.each(palettes)("$brand $mode keeps success green, warning amber and error red", ({ palette }) => {
    expect(hue(palette["--success"])).toBeGreaterThan(90); expect(hue(palette["--success"])).toBeLessThan(170);
    expect(hue(palette["--category-amber-ink"])).toBeGreaterThan(20); expect(hue(palette["--category-amber-ink"])).toBeLessThan(55);
    const red = hue(palette["--destructive"]); expect(red > 330 || red < 15, palette["--destructive"]).toBe(true);
  });
  it("paints Original's section accents with the prototype's measured values (port plan section 5)", () => {
    const night = themeRegistry.original.dark as Record<string, string>, day = themeRegistry.original.light as Record<string, string>;
    expect(SECTION_ACCENTS.map((name) => [night[`--accent-${name}`], night[`--accent-${name}-soft`]])).toEqual([["#a3c8b5", "#2c3a33"], ["#a9c3d9", "#2b3544"], ["#c9badc", "#383647"], ["#d5bd9d", "#433a31"], ["#dfb5b9", "#462e36"]]);
    expect(SECTION_ACCENTS.map((name) => [day[`--accent-${name}`], day[`--accent-${name}-soft`]])).toEqual([["#375244", "#edf1ef"], ["#354f64", "#eff3f6"], ["#59446a", "#f4f1f6"], ["#5f492c", "#f5f2ee"], ["#6b4149", "#f7f1f2"]]);
    // The prototype's own tokens agree (the port of appearance.js tokensFor), and harvest-v2's extra surfaces did not move them.
    expect(prototypeTokens(originalPalette, "dark")["--hv-blue"]).toBe(night["--accent-blue"]);
    expect(prototypeTokens(originalPalette, "light")["--hv-sage"]).toBe(day["--accent-sage"]);
  });
  it.each(palettes)("$brand $mode: the campaign wizard's supporting tones are the section accents (one accent set, founder 3 Dec 2026)", ({ palette }) => {
    expect([1, 2, 3].map((n) => [palette[`--accent-support-${n}`], palette[`--accent-support-${n}-soft`]]))
      .toEqual([["--accent-sage", "--accent-sage-soft"], ["--accent-blue", "--accent-blue-soft"], ["--accent-violet", "--accent-violet-soft"]].map(([ink, soft]) => [palette[ink], palette[soft]]));
    expect(palette["--accent-primary"]).toBe(palette["--accent-sage"]);
  });
  it.each(palettes.filter(({ mode }) => mode === "dark"))("$brand Night keeps artwork highlights (beams, pins, dots) at 3:1 on the deep end of each gradient", ({ palette }) => {
    for (const slot of [1, 2, 3, 4, 5]) expect(contrastRatio(palette[`--art-${slot}-glow`], palette[`--art-${slot}-to`])).toBeGreaterThanOrEqual(3);
  });
  it("keeps the two identical source palettes identical (Amber Hearth and Darkmatter)", () => {
    expect(themeRegistry["amber-hearth"].light).toEqual(themeRegistry.darkmatter.light);
    expect(themeRegistry["amber-hearth"].dark).toEqual(themeRegistry.darkmatter.dark);
  });
  it("cycles section accents sage, blue, violet, sand and exposes Tailwind utilities for each", () => {
    expect([0, 1, 2, 3, 4, 7, -1].map(sectionAccent)).toEqual(["sage", "blue", "violet", "sand", "sage", "sand", "sand"]);
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const name of SECTION_ACCENTS) expect(css).toContain(`--color-accent-${name}: var(--accent-${name}); --color-accent-${name}-soft: var(--accent-${name}-soft);`);
    for (const name of SECTION_ACCENT_CYCLE) expect(sectionAccentClasses[name]).toEqual({ icon: `text-accent-${name}`, soft: `bg-accent-${name}-soft` });
  });
  it("draws miniature previews in a fixed mode", () => {
    for (const brand of BRAND_THEMES) for (const mode of COLOR_MODES) expect(themeStyles).toContain(`.theme-preview.theme-preview[data-preview-brand="${brand}"][data-preview-mode="${mode}"]`);
  });
});
