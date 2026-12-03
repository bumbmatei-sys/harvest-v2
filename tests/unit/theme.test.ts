import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { actionForeground, contrastRatio, resolveBrandTheme, themeBootstrap } from "../../src/lib/theme";
import { contactInput } from "../../src/lib/contact-input";
import { can } from "../../src/server/permissions";
describe("appearance precedence and pre-paint script", () => {
  it.each([
    [null, null, "original"], [null, "terracotta", "terracotta"], ["original", "terracotta", "original"],
    ["emerald", "terracotta", "emerald"], ["invalid", "terracotta", "terracotta"], ["invalid", "invalid", "original"],
    // Dropped themes (founder decision, 3 Dec 2026): a saved Harvest or Studio choice moves to Original, not to the ministry default.
    ["harvest", "terracotta", "original"], ["studio", null, "original"], [null, "harvest", "original"],
    // Renamed away from product names (founder decision, 3 Dec 2026): a saved source id moves to its Harvest name.
    ["claude", "emerald", "terracotta"], ["discord-linen", null, "linen"], [null, "supabase", "emerald"],
  ])("resolves user %s and workspace %s", (user, workspace, expected) => {
    expect(resolveBrandTheme(user, workspace)).toBe(expected);
  });
  it.each([false, true])("initializes both axes before hydration with blocked storage = %s", (blocked) => {
    const root = { dataset: {} as Record<string, string>, classList: { toggle: () => {} } };
    runInNewContext(themeBootstrap("terracotta"), { document: { documentElement: root }, localStorage: { getItem: () => { if (blocked) throw new Error("blocked"); return null; } }, matchMedia: () => ({ matches: true }) });
    expect(root.dataset).toMatchObject({ workspaceTheme: "terracotta", brandTheme: "terracotta", theme: "dark" });
  });
  it.each([["harvest", "original"], ["studio", "original"], ["claude", "terracotta"], ["supabase", "emerald"], ["discord-linen", "linen"]])("moves a saved %s theme to %s before paint and rewrites the saved choice", (retired, replacement) => {
    const root = { dataset: {} as Record<string, string>, classList: { toggle: () => {} } };
    const stored: Record<string, string> = { "harvest-brand-theme": retired, "harvest-color-mode": "system" };
    runInNewContext(themeBootstrap("terracotta"), { document: { documentElement: root }, localStorage: { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => { stored[key] = value; } }, matchMedia: () => ({ matches: false }) });
    expect(root.dataset).toMatchObject({ workspaceTheme: "terracotta", brandOverride: replacement, brandTheme: replacement, modeOverride: "system", theme: "light" });
    expect(stored["harvest-brand-theme"]).toBe(replacement);
  });
  it("preserves the documented AA contrast at rest and hover", () => {
    expect(contrastRatio("#C9963A", "#2D2519")).toBeGreaterThan(5.6);
    expect(contrastRatio("#CEA04E", "#2D2519")).toBeGreaterThan(6.2);
    expect(actionForeground("#C9963A")).toBe("#2D2519");
    expect(actionForeground("#1A1A1A")).toBe("#FFFFFF");
    expect(() => contrastRatio("red", "#FFFFFF")).toThrow();
  });
});
describe("contact input and permissions", () => {
  it("normalizes identifiers without merging contacts", () => {
    expect(contactInput.parse({ name: " Person ", email: "Person@EXAMPLE.test", phone: "+49 (123) 456-7890" })).toMatchObject({ name: "Person", email: "person@example.test", phone: "+491234567890" });
    expect(contactInput.safeParse({ name: "Person", tenantId: "injected" }).success).toBe(false);
    expect(contactInput.safeParse({ name: "Person", phone: "12345" }).success).toBe(false);
    expect(contactInput.safeParse({ name: " " }).success).toBe(false);
  });
  it("permits member contact writes, viewer reads and admin settings", () => {
    expect(can("member", "contacts:write")).toBe(true);
    expect(can("viewer", "contacts:read")).toBe(false);
    expect(can("viewer", "contacts:write")).toBe(false);
    expect(can("member", "settings:write")).toBe(false);
    expect(can("admin", "settings:write")).toBe(true);
    expect(can("unknown", "contacts:read")).toBe(false);
  });
});

import { BRAND_THEMES, CHART_TOKENS, COLOR_MODES, isBrandTheme, themeRegistry, themeStyles } from "../../src/lib/theme-registry";
describe("theme registry", () => {
  it("defines complete palettes for each brand and color mode", () => {
    const tokens = Object.keys(themeRegistry.original.light).sort();
    for (const brand of BRAND_THEMES) for (const mode of COLOR_MODES) {
      const palette = themeRegistry[brand][mode];
      expect(Object.keys(palette).sort()).toEqual(tokens);
      expect(themeStyles).toContain(`[data-brand-theme="${brand}"][data-theme="${mode}"]`);
      expect(contrastRatio(palette["--brand-color"], palette["--action-foreground"])).toBeGreaterThanOrEqual(4.5);
      // Founder decision, 3 Dec 2026: Original's buttons are Facebook blue #1877F2 with white text (4.23:1).
      expect(contrastRatio(palette["--action-fill"], palette["--action-fill-foreground"])).toBeGreaterThanOrEqual(brand === "original" ? 4.2 : 4.5);
      expect(contrastRatio(palette["--action-hover"], palette["--action-fill-foreground"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette["--text-strong"], palette["--surface"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette["--text-muted"], palette["--surface-card"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette["--text-muted"], palette["--surface-tint"])).toBeGreaterThanOrEqual(4.5);
      expect(palette["--earth"].toLowerCase()).toBe("#2d2519");
    }
  });
  it("defines five distinct chart tokens per palette with 3:1 non-text contrast on card and page", () => {
    expect(CHART_TOKENS).toHaveLength(5);
    for (const brand of BRAND_THEMES) for (const mode of COLOR_MODES) {
      const palette = themeRegistry[brand][mode];
      const colors = CHART_TOKENS.map((token) => palette[token]);
      expect(new Set(colors).size).toBe(5);
      for (const color of colors) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrastRatio(color, palette["--surface-card"])).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(color, palette["--surface"])).toBeGreaterThanOrEqual(3);
      }
      expect(themeStyles).toContain(`--chart-5:${colors[4]}`);
    }
  });
  it("paints Original with the Harvest Mobile palette (Day and Night) and keeps focus rings visible in every palette", () => {
    const day = themeRegistry.original.light, night = themeRegistry.original.dark;
    expect([day["--surface"], day["--surface-card"], day["--action-fill"], day["--action-fill-foreground"], day["--border-default"]]).toEqual(["#f6f7f7", "#ffffff", "#1877f2", "#ffffff", "#dce1df"]);
    expect([night["--surface"], night["--surface-card"], night["--surface-raised"], night["--action-fill"], night["--action-fill-foreground"], night["--border-default"], night["--text-strong"], night["--brand-color"]])
      .toEqual(["#16181b", "#222427", "#292b2f", "#1877f2", "#ffffff", "#32353a", "#f0f0f2", "#99c3f9"]);
    for (const brand of BRAND_THEMES) for (const mode of COLOR_MODES) {
      const palette = themeRegistry[brand][mode];
      expect(contrastRatio(palette["--ring"], palette["--surface-card"]), `${brand} ${mode}`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(palette["--brand-color"], palette["--surface-sunken"]), `${brand} ${mode}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps the primary colour readable as link text (text-primary) on cards in every palette", () => {
    for (const brand of BRAND_THEMES) for (const mode of COLOR_MODES) {
      const palette = themeRegistry[brand][mode];
      expect(contrastRatio(palette["--brand-color"], palette["--surface-card"]), `${brand} ${mode}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it.each(["__proto__", "constructor", "<script>", null])("rejects unregistered theme %s", (value) => expect(isBrandTheme(value)).toBe(false));
});

describe("success token (done step check)", () => {
  it("is defined in every palette and meets AA against the sidebar, the card background and its tint", () => {
    const palettes = JSON.stringify(themeRegistry).match(/"--success":"#[0-9a-f]{6}"/gi) ?? [];
    expect(palettes.length).toBeGreaterThanOrEqual(4);
    const walk = (node: unknown): Record<string, string>[] => node && typeof node === "object" ? [...("--success" in (node as object) ? [node as Record<string, string>] : []), ...Object.values(node as object).flatMap(walk)] : [];
    for (const palette of walk(themeRegistry)) {
      for (const against of ["--sidebar", "--card", "--category-green-tint"]) if (palette[against]) expect(contrastRatio(palette["--success"], palette[against]), `${palette["--success"]} on ${against}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
