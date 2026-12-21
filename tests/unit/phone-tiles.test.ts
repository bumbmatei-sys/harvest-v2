import { describe, expect, it } from "vitest";
import { phoneChrome } from "../../src/lib/theme-registry";

// The shared app tiles (grid, dock and Home): Night carries the founder mockup's colours (docs/design/reference/navigation/nav-reference.html `apps` map, the
// tone's reference app), Day keeps a white icon at 3:1 or better.
const channel = (hex: string, at: number) => { const value = parseInt(hex.slice(at, at + 2), 16) / 255; return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const night: Record<string, string> = { blue: "#678af0", violet: "#8365e8", rose: "#e0768d", teal: "#3d9d9b", orange: "#d58e48", gold: "#d8a54e", slate: "#797e8e", green: "#3ba68b" };

describe("phone app tiles", () => {
  const light = phoneChrome.light as Record<string, string>, dark = phoneChrome.dark as Record<string, string>;
  it("Night uses the mockup's colour for each tone, deepened only where a white icon would fall below 3:1 (founder, 20 Dec 2026: gold, orange, rose, green)", () => {
    for (const [tone, hex] of Object.entries(night)) {
      if (contrast(hex, dark["--hv-tile-fg"]) >= 3) expect(dark[`--hv-tile-${tone}`], tone).toBe(hex);
      else { expect(dark[`--hv-tile-${tone}`], tone).not.toBe(hex); expect(contrast(dark[`--hv-tile-${tone}`], dark["--hv-tile-fg"]), tone).toBeGreaterThanOrEqual(3); }
    }
  });
  it("Night keeps a white icon at 3:1 or better on every tone, the newer ones included", () => {
    for (const tone of [...Object.keys(night), "fuchsia", "sky", "lime", "indigo"]) expect(contrast(dark[`--hv-tile-${tone}`], dark["--hv-tile-fg"]), tone).toBeGreaterThanOrEqual(3);
  });
  it("Day keeps a white icon at 3:1 or better", () => {
    for (const tone of Object.keys(night)) expect(contrast(light[`--hv-tile-${tone}`], light["--hv-tile-fg"]), tone).toBeGreaterThanOrEqual(3);
  });
});
