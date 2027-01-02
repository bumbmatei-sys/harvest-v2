import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND_THEMES, homeHeroVars, phoneChrome, themeRegistry } from "@/lib/theme-registry";

// The dock's accent is one formula over the theme's --primary (founder, 22 Dec 2026). This evaluates the very CSS strings for every theme, Day and Night:
// the active background keeps the theme's hue and the icon and text on it stay readable.
type Rgb = [number, number, number];
const hex = (value: string): Rgb => {
  const h = value.replace("#", ""); const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
};
/** `#rrggbb`, `var(--x)` or `color-mix(in srgb, A n%, B)`, against the theme's tokens. */
function color(value: string, vars: Record<string, string>): Rgb {
  const text = value.trim();
  if (text.startsWith("#")) return hex(text);
  const ref = text.match(/^var\((--[\w-]+)\)$/);
  if (ref) return color(vars[ref[1]], vars);
  const mix = text.match(/^color-mix\(in srgb, (var\(--[\w-]+\)) (\d+)%, (var\(--[\w-]+\)|#[0-9a-fA-F]+)\)$/);
  if (!mix) throw new Error(`Unreadable colour: ${value}`);
  const a = color(mix[1], vars), b = color(mix[3], vars), p = Number(mix[2]) / 100;
  return a.map((channel, i) => channel * p + b[i] * (1 - p)) as Rgb;
}
const stops = (gradient: string, vars: Record<string, string>) => (gradient.match(/color-mix\(in srgb, var\(--[\w-]+\) \d+%, (?:var\(--[\w-]+\)|#[0-9a-fA-F]+)\)|var\(--card\)/g) ?? []).map((stop) => color(stop, vars));
const luminance = (rgb: Rgb) => { const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const hue = ([r, g, b]: Rgb) => { const max = Math.max(r, g, b), d = max - Math.min(r, g, b); if (d === 0) return { hue: 0, chroma: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return { hue: h * 60, chroma: d }; };

describe("the dock accent follows every theme's primary colour", () => {
  for (const brand of BRAND_THEMES) for (const mode of ["light", "dark"] as const) it(`${brand} ${mode}`, () => {
    const tokens: Record<string, string> = themeRegistry[brand][mode];
    const vars: Record<string, string> = { "--primary": tokens["--primary"], "--card": tokens["--surface-card"], "--foreground": tokens["--text-strong"] };
    // Original Night on phones uses the reference's neutral card.
    if (brand === "original" && mode === "dark") vars["--card"] = "#202023";
    const chrome = phoneChrome[mode], primary = hue(color("var(--primary)", vars));
    const active = stops(chrome["--hv-dock-active"], vars), foreground = color(chrome["--hv-dock-active-fg"], vars);
    expect(active).toHaveLength(3);
    for (const stop of active) {
      const found = hue(stop);
      // A grey primary has no hue to follow; a coloured one must keep its own.
      if (primary.chroma > 30 && found.chroma > 12) expect(Math.min(Math.abs(found.hue - primary.hue), 360 - Math.abs(found.hue - primary.hue)), "hue").toBeLessThanOrEqual(35);
      expect(contrast(foreground, stop), "icon and text on the active tab").toBeGreaterThanOrEqual(4.5);
    }
    for (const stop of stops(homeHeroVars(mode === "light")["--hv-hero"], vars)) expect(contrast(hex("#ffffff"), stop), "white text on the Home card").toBeGreaterThanOrEqual(4.5);
  });
  it("draws the pinned app's tick so it can be seen on the accent (3:1) in every theme", () => {
    for (const brand of BRAND_THEMES) for (const mode of ["light", "dark"] as const) {
      const tokens: Record<string, string> = themeRegistry[brand][mode];
      expect(contrast(color(tokens["--primary-foreground"], tokens), color(tokens["--primary"], tokens)), `${brand} ${mode}`).toBeGreaterThanOrEqual(3);
    }
    expect(phoneChrome.dark["--hv-blue"]).toBe("var(--primary)");
  });
  it("keeps no fixed colour in the accent", () => {
    for (const mode of ["light", "dark"] as const) for (const name of ["--hv-dock-active", "--hv-dock-active-fg", "--hv-dock-glow", "--hv-dock-icon-glow", "--hv-accent-text", "--hv-dot", "--hv-blue", "--hv-fab-shadow"] as const)
      expect(phoneChrome[mode][name].replace("0 5px 16px", ""), `${mode} ${name}`).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
  it("keeps profile initials on the theme primary with readable contrast (4.5:1) and avoids brown avatar-1", () => {
    for (const mode of ["light", "dark"] as const) {
      expect(phoneChrome[mode]["--hv-avatar-grad"], `${mode} avatar grad`).toBe("linear-gradient(140deg, var(--primary), var(--primary))");
      expect(phoneChrome[mode]["--hv-avatar-fg"], `${mode} avatar fg`).toBe("var(--primary-foreground)");
      expect(phoneChrome[mode]["--hv-avatar-1"], `${mode} avatar 1`).not.toMatch(/906e59|816250|8a5f50|a57666|593d43/i);
    }
    for (const brand of BRAND_THEMES) for (const mode of ["light", "dark"] as const) {
      const tokens: Record<string, string> = themeRegistry[brand][mode];
      expect(contrast(color(tokens["--primary-foreground"], tokens), color(tokens["--primary"], tokens)), `${brand} ${mode} initials contrast`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps the initials on the four list colours readable in every theme (4.5:1), whatever the theme's primary is", () => {
    // The four colours are the Original pair in light and dark; every other palette takes the dark four (theme-registry.ts).
    for (const mode of ["light", "dark"] as const) for (const tone of [1, 2, 3, 4] as const) for (const stop of phoneChrome[mode][`--hv-avatar-${tone}`].match(/#[0-9a-f]{6}/gi)!)
      expect(contrast(color(phoneChrome[mode]["--hv-avatar-tone-fg"], {}), color(stop, {})), `${mode} tone ${tone} ${stop}`).toBeGreaterThanOrEqual(4.5);
    // The screens that draw a list colour take that text colour, not the one made for the primary circle.
    for (const file of ["src/components/connect-chats/connect-chats.tsx", "src/app/account/welcome/page.tsx", "src/app/globals.css"])
      expect(readFileSync(file, "utf8"), file).toContain("--hv-avatar-tone-fg");
  });
});
