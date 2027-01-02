import { describe, expect, it } from "vitest";
import { ministryDrawerTiles } from "@/lib/phone-apps";
import { COLOR_MODES, phoneChrome } from "@/lib/theme-registry";

// The founder's "Soft tinted" drawer (31 December 2026): the module's colour at 8 to 12% behind a deeper glyph in light, its own values in dark, and
// the glyph at 3:1 or more against its tile in both. The numbers are the theme's tokens; the mixing is the stylesheet's (globals.css, .hv-soft-tile).
type Rgb = [number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const mix = (colour: Rgb, share: number, other: Rgb) => colour.map((channel, index) => channel * share + other[index] * (1 - share)) as Rgb;
const luminance = (colour: Rgb) => { const [r, g, b] = colour.map((channel) => { const v = channel / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: Rgb, b: Rgb) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };

describe("the drawer's soft tinted tiles", () => {
  it.each(COLOR_MODES)("keeps every glyph at 3:1 or more on its tile in %s", (mode) => {
    const tokens = phoneChrome[mode] as Record<string, string>, share = (name: string) => parseFloat(tokens[name]) / 100;
    if (mode === "light") { expect(share("--hv-soft-tint")).toBeGreaterThanOrEqual(0.08); expect(share("--hv-soft-tint")).toBeLessThanOrEqual(0.12); }
    // The ministry's twelve, and the tile colours the personal app's tools wear.
    const names = [...ministryDrawerTiles.map(({ id }) => `--hv-drawer-${id}`), ...Object.keys(tokens).filter((name) => /^--hv-tile-(blue|violet|rose|teal|orange|gold|slate|green|fuchsia|sky|lime|indigo)$/.test(name))];
    expect(names).toHaveLength(24);
    for (const name of names) {
      const colour = rgb(tokens[name]);
      const tile = mix(colour, share("--hv-soft-tint"), rgb(tokens["--hv-soft-base"])), glyph = mix(colour, share("--hv-soft-glyph"), rgb(tokens["--hv-soft-ink"]));
      expect(contrast(glyph, tile), `${name} ${mode}`).toBeGreaterThanOrEqual(3);
      // The open app's tile carries the same glyph on a stronger tint.
      expect(contrast(glyph, mix(colour, share("--hv-soft-tint") * 2.25, rgb(tokens["--hv-soft-base"]))), `${name} ${mode} chosen`).toBeGreaterThanOrEqual(3);
    }
  });
});
