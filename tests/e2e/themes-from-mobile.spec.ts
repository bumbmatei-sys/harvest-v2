import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { BRAND_THEMES, themeRegistry, type BrandTheme } from "../../src/lib/theme-registry";

// Themes from Harvest Mobile (founder decision, 3 Dec 2026): the Appearance picker (Day/Night/System and 13 themes), the move of a saved dropped
// theme to Original, the section accent utilities, and screenshots of the picker and of the People list in several themes.
const evidence = process.env.THEMES_SHOTS_DIR ?? "docs/screenshots/themes-from-mobile";
const rgb = (hex: string) => `rgb(${hex.match(/[0-9a-f]{2}/g)!.map((pair) => parseInt(pair, 16)).join(", ")})`;
test.use({ reducedMotion: "reduce" });

async function look(page: Page, brand: BrandTheme | null, mode: "light" | "dark" | "system") {
  await page.evaluate(([b, m]) => { if (b) localStorage.setItem("harvest-brand-theme", b); else localStorage.removeItem("harvest-brand-theme"); localStorage.setItem("harvest-color-mode", m!); }, [brand, mode]);
  await page.reload();
  // /appearance is now the Settings pop-up over Home. Once it is up it hides the page's own heading from roles, so wait for the pop-up there.
  const scope = new URL(page.url()).searchParams.has("settings") ? page.getByRole("dialog") : page;
  await expect(scope.getByRole("heading").first()).toBeVisible();
  await settleForAxe(page);
}
async function axe(page: Page, name: string) {
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), `axe: ${name}`).toEqual([]);
}

test("Appearance offers Day/Night/System and the 13 themes, applies them at once and paints them across the app", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Themes Church", audience: "church" } })).json()).tenantId as string;
  for (const name of ["Synthetic Ada Rivers", "Synthetic Ben Okafor", "Synthetic Cara Lind"])
    expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name } })).status()).toBe(201);
  const appearance = `/workspaces/${tenant}/appearance`, people = `/workspaces/${tenant}/crm/people`;

  // A saved dropped theme moves to Original before paint, and the saved choice is rewritten.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(appearance);
  await page.evaluate(() => localStorage.setItem("harvest-brand-theme", "studio"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "original");
  expect(await page.evaluate(() => localStorage.getItem("harvest-brand-theme"))).toBe("original");
  // A saved source id of a renamed theme (no product names in the app) moves to its Harvest name.
  await page.evaluate(() => localStorage.setItem("harvest-brand-theme", "discord-linen"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "linen");
  expect(await page.evaluate(() => localStorage.getItem("harvest-brand-theme"))).toBe("linen");
  await page.evaluate(() => localStorage.removeItem("harvest-brand-theme"));

  // The picker: three mode tiles and 13 theme tiles; choices apply at once and are saved.
  const modes = page.getByRole("radiogroup", { name: "Color mode" }), themes = page.getByRole("radiogroup", { name: "Themes" });
  await expect(modes.getByRole("radio")).toHaveCount(3);
  await expect(themes.getByRole("radio")).toHaveCount(13);
  await page.getByTestId("appearance-mode-dark").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => localStorage.getItem("harvest-color-mode"))).toBe("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByTestId("appearance-mode-system").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("harvest-color-mode"))).toBe("system");
  await expect(page.getByText("Following your device · Day")).toBeVisible();
  await page.getByTestId("appearance-theme-meridian-blue").click();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "meridian-blue");
  await expect(page.locator("body")).toHaveCSS("background-color", rgb(themeRegistry["meridian-blue"].light["--surface"]));
  // There is no ministry-wide default theme to go back to (founder decision, 13 Dec 2026): picking Original returns to it.
  await page.getByTestId("appearance-theme-original").click();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "original");

  // Section accent utilities resolve to the active theme's tokens.
  for (const brand of ["original", "terracotta"] as const) for (const mode of ["light", "dark"] as const) {
    await look(page, brand, mode);
    const colours = await page.evaluate(() => ["text-accent-sage", "text-accent-blue", "text-accent-violet", "text-accent-sand"].map((name) => {
      const probe = document.createElement("span"); probe.className = name; document.body.append(probe);
      const colour = getComputedStyle(probe).color; probe.remove(); return colour;
    }));
    const palette = themeRegistry[brand][mode] as Record<string, string>;
    expect(colours).toEqual(["sage", "blue", "violet", "sand"].map((name) => rgb(palette[`--accent-${name}`])));
  }

  // Screenshots: the picker at 1440 and 390 in Day and Night (Original), with axe.
  for (const width of [1440, 390]) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
    await look(page, null, mode);
    await axe(page, `appearance ${width} ${mode}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `${evidence}/appearance-${width}-${mode}.png`, fullPage: true, animations: "disabled" });
  }
  // The picker with another theme active (selected tile and check).
  await page.setViewportSize({ width: 1440, height: 1000 });
  await look(page, "taranom-emerald-gold", "dark");
  await page.screenshot({ path: `${evidence}/appearance-1440-dark-taranom.png`, fullPage: true, animations: "disabled" });

  // The People list in five themes (both modes for two of them), desktop and phone.
  await page.goto(people);
  const shots: [BrandTheme, "light" | "dark", number][] = [["original", "light", 1440], ["original", "dark", 1440], ["terracotta", "light", 1440], ["sage-garden", "dark", 1440],
    ["honey-glow-gold", "light", 1440], ["taranom-emerald-gold", "dark", 1440], ["taranom-emerald-gold", "light", 390], ["terracotta", "dark", 390]];
  for (const [brand, mode, width] of shots) {
    await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
    await look(page, brand, mode);
    await expect(page.getByText("Synthetic Ada Rivers", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("background-color", rgb(themeRegistry[brand][mode]["--surface"]));
    await axe(page, `people ${brand} ${mode} ${width}`);
    await page.screenshot({ path: `${evidence}/people-${brand}-${mode}-${width}.png`, fullPage: true, animations: "disabled" });
  }
  // Desktop: the picker lives in the Settings pop-up's Appearance section (founder request 3 Dec 2026), the same panel as the page.
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const mode of ["light", "dark"] as const) {
    await page.goto(people);
    await look(page, null, mode);
    await page.goto(`${people}?settings=appearance`);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible();
    await expect(dialog.getByRole("radiogroup", { name: "Themes" }).getByRole("radio")).toHaveCount(13);
    await expect(dialog.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio")).toHaveCount(3);
    // There is no ministry theme control (founder decision, 13 Dec 2026); /appearance opens this same section.
    await expect(dialog.getByRole("combobox", { name: "Ministry theme" })).toHaveCount(0);
    await settleForAxe(page);
    await axe(page, `settings appearance ${mode}`);
    await page.screenshot({ path: `${evidence}/settings-appearance-1440-${mode}.png`, animations: "disabled" });
  }
  await page.getByRole("dialog").getByTestId("appearance-theme-linen").click();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "linen");
  await page.goto(people);
  await look(page, null, "light");

  // Phone menu (the default phone layout): section pills, page pills and create-menu icons take the section accents, Original Day and Night at 390.
  // The Home dashboard, because the + shows only on the Home tab's section home pages (founder, 4 Dec 2026).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/home`);
  for (const mode of ["light", "dark"] as const) {
    await look(page, null, mode);
    await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
    if (unifiedNavOn) {
      // The unified Home body paints its favorite app tiles with the shared tile tones instead of the section accents. The counts above them are flat
      // neutral icons ("Minimal metrics"), so the favorites are where the tones are.
      const favorites = page.locator("[data-ministry-home-body] [data-home-favorite] .hv-soft-tile");
      await expect(favorites).toHaveCount(4);
      const tones = await favorites.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor));
      expect(new Set(tones).size, "more than one tile tone").toBeGreaterThan(1);
      for (const colour of tones) expect(colour, "a painted tile").not.toBe("rgba(0, 0, 0, 0)");
    } else {
      const icons = await page.locator('svg[class*="text-accent-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("class")!.match(/text-accent-(\w+)/)![1]));
      expect(icons.slice(0, 4).length, "accent-coloured pill icons").toBeGreaterThan(1);
      expect(icons.slice(0, 2)).toEqual(["sage", "blue"]);
    }
    await page.screenshot({ path: `${evidence}/phone-menu-original-${mode}-390.png`, animations: "disabled" });
    await page.getByRole("button", { name: "Create" }).click();
    const sheet = page.getByRole("dialog", { name: "Create" });
    await expect(sheet).toBeVisible();
    // The Create sheet's rows wear the shared app-tile tones (`--hv-tile-*`, the same tiles as the dock grid), painted with the theme's own values.
    const tiles = await sheet.locator('[data-create-kind] > span[aria-hidden="true"]').evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor));
    expect(tiles.length, "create tiles").toBeGreaterThan(3);
    expect(new Set(tiles).size, "more than one tile tone").toBeGreaterThan(1);
    for (const colour of tiles) expect(colour, "an opaque theme colour").not.toBe("rgba(0, 0, 0, 0)");
    await settleForAxe(page);
    await page.screenshot({ path: `${evidence}/phone-create-menu-original-${mode}-390.png`, animations: "disabled" });
    await page.keyboard.press("Escape");
  }

  // Every theme paints the shell in both modes without axe violations on the People list.
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const brand of BRAND_THEMES) for (const mode of ["light", "dark"] as const) {
    await look(page, brand, mode);
    await expect(page.locator("html")).toHaveAttribute("data-brand-theme", brand);
    await axe(page, `people ${brand} ${mode}`);
  }
});
