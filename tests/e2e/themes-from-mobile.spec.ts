import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { BRAND_THEMES, themeRegistry, type BrandTheme } from "../../src/lib/theme-registry";

// Themes from Harvest Mobile (founder decision, 3 Dec 2026): the Appearance picker (Day/Night/System and 13 themes), the move of a saved dropped
// theme to Original, the section accent utilities, and screenshots of the picker and of the People list in several themes.
const evidence = process.env.THEMES_SHOTS_DIR ?? "docs/screenshots/themes-from-mobile";
const rgb = (hex: string) => `rgb(${hex.match(/[0-9a-f]{2}/g)!.map((pair) => parseInt(pair, 16)).join(", ")})`;
test.use({ reducedMotion: "reduce" });

async function look(page: Page, brand: BrandTheme | null, mode: "light" | "dark" | "system") {
  await page.evaluate(([b, m]) => { if (b) localStorage.setItem("harvest-brand-theme", b); else localStorage.removeItem("harvest-brand-theme"); localStorage.setItem("harvest-color-mode", m!); }, [brand, mode]);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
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
  await page.getByRole("button", { name: "Ministry default" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "original");

  // Section accent utilities resolve to the active theme's tokens.
  for (const brand of ["original", "claude"] as const) for (const mode of ["light", "dark"] as const) {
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
  const shots: [BrandTheme, "light" | "dark", number][] = [["original", "light", 1440], ["original", "dark", 1440], ["claude", "light", 1440], ["sage-garden", "dark", 1440],
    ["honey-glow-gold", "light", 1440], ["taranom-emerald-gold", "dark", 1440], ["taranom-emerald-gold", "light", 390], ["claude", "dark", 390]];
  for (const [brand, mode, width] of shots) {
    await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
    await look(page, brand, mode);
    await expect(page.getByText("Synthetic Ada Rivers", { exact: true }).first()).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("background-color", rgb(themeRegistry[brand][mode]["--surface"]));
    await axe(page, `people ${brand} ${mode} ${width}`);
    await page.screenshot({ path: `${evidence}/people-${brand}-${mode}-${width}.png`, fullPage: true, animations: "disabled" });
  }
  // Every theme paints the shell in both modes without axe violations on the People list.
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const brand of BRAND_THEMES) for (const mode of ["light", "dark"] as const) {
    await look(page, brand, mode);
    await expect(page.locator("html")).toHaveAttribute("data-brand-theme", brand);
    await axe(page, `people ${brand} ${mode}`);
  }
});
