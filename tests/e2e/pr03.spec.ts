import { mkdir, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { BRAND_THEMES, COLOR_MODES, themeRegistry } from "../../src/lib/theme-registry";
import { signIn, origin } from "./helpers/session";
import { readFileSync } from "node:fs";
const themeNames = (JSON.parse(readFileSync("messages/en.json", "utf8")) as { ThemeNames: Record<string, string> }).ThemeNames;
const evidence = "docs/screenshots/pr03";
test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });

async function setTheme(page: Page, brand: string, mode: string) {
  const name = themeNames[themeRegistry[brand as keyof typeof themeRegistry].labelKey];
  const account = page.getByRole("button", { name: "Account menu", exact: true });
  if (new URL(page.url()).searchParams.get("settings") === "appearance") {
    // /appearance opens the Settings pop-up, which hides the account menu behind it: choose brand and mode on its own tiles.
    await page.getByRole("dialog").getByTestId(`appearance-theme-${brand}`).click();
    await page.getByRole("dialog").getByTestId(`appearance-mode-${mode}`).click();
  } else if (await account.count()) {
    await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
    // The brand theme is chosen in Settings > Appearance (the account menu follows the founder's mockup and has no theme rows).
    await account.click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Appearance", exact: true }).click();
    await page.getByRole("dialog").getByTestId(`appearance-theme-${brand}`).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } else {
    await page.getByRole("combobox", { name: "Brand theme", exact: true }).click();
    await page.getByRole("option", { name, exact: true }).click();
  }
  if (await page.locator("html").getAttribute("data-theme") !== mode) await page.getByRole("button", { name: new RegExp(`^Switch to ${mode}`) }).click();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", brand);
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
}

test("PR03: each theme, semantic colors, profile locale persistence, screenshots and axe", async ({ page, request }) => {
  test.setTimeout(1_500_000);
  const errors: string[] = [], results: { screen: string; violations: number }[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir(evidence, { recursive: true });
  async function capture(screen: string) {
    await page.evaluate(() => document.fonts.ready);
    const hardcoded = await page.evaluate(() => [...document.querySelectorAll("body *")].flatMap((element) => {
      const classes = element.getAttribute("class") ?? "", style = element.getAttribute("style") ?? "";
      return /(?:bg|text|border|ring|fill|stroke)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|green|blue|purple|pink)(?:-\d+)?(?:[\s/:]|$)/.test(classes) || /#[\da-f]{3,8}\b|\brgba?\(/i.test(style) ? [element.tagName] : [];
    }));
    expect(hardcoded).toEqual([]);
    expect((await page.locator("body").innerText())).not.toContain("MISSING_MESSAGE");
    // A theme switch animates colors (for example transition-colors on grid rows); measuring contrast mid-transition
    // reads a blend of the old and new theme. Wait until no CSS transition is running, as crm07.spec.ts does.
    await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSTransition) || animation.playState !== "running"));
    const axe = await new AxeBuilder({ page }).analyze();
    results.push({ screen, violations: axe.violations.length });
    expect(axe.violations, screen).toEqual([]);
    await page.screenshot({ path: `${evidence}/${screen}.png`, fullPage: true, animations: "disabled" });
  }
  // The sign-in page has no brand or Day/Night controls (17 Dec 2026): it follows the device colour scheme, so both modes are captured by emulation
  // (reloaded, because the theme is applied on load). The brand sweep runs on the signed-in screens below.
  await page.goto("/sign-in");
  for (const mode of COLOR_MODES) {
    await page.emulateMedia({ colorScheme: mode });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    await capture(`sign-in-${mode}`);
  }
  await page.emulateMedia({ colorScheme: "light" });
  expect((await request.patch("/api/profile", { headers: { origin }, data: { locale: "en" } })).status()).toBe(401);
  await signIn(page);
  const workspace = await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Harvest PR03 workspace" } });
  expect(workspace.status()).toBe(201);
  const tenantId = (await workspace.json()).tenantId, base = `/workspaces/${tenantId}`;
  const contact = await page.request.post(`${base.replace("/workspaces", "/api/workspaces")}/contacts`, { headers: { origin }, data: { name: "Synthetic Alex Rivers", email: "alex@example.test", notes: "Synthetic contact for theme verification." } });
  expect(contact.status()).toBe(201);
  const contactId = (await contact.json()).id;
  await page.goto("/profile");
  expect((await page.request.patch("/api/profile", { headers: { origin: "https://untrusted.example.test" }, data: { locale: "en" } })).status()).toBe(403);
  for (const data of [{ locale: "fr" }, { locale: "en", userId: "injected" }]) expect((await page.request.patch("/api/profile", { headers: { origin }, data })).status()).toBe(400);
  // The old profile page is gone: with a ministry it opens Settings there.
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/home\?settings=account$/);
  expect((await page.request.patch("/api/profile", { headers: { origin }, data: { locale: "en" } })).status()).toBe(200);
  expect((await (await page.request.get("/api/profile")).json()).locale).toBe("en");
  const screens = { workspaces: "/workspaces", contacts: `${base}/crm/people`, "contact-detail": `${base}/crm/people/${contactId}`, files: `${base}/files`, appearance: `${base}/appearance` };
  for (const [screen, path] of Object.entries(screens)) {
    await page.goto(path);
    for (const brand of BRAND_THEMES) for (const mode of COLOR_MODES) {
      await setTheme(page, brand, mode);
      const primary = await page.evaluate(() => {
        const css = getComputedStyle(document.documentElement);
        return { background: css.getPropertyValue("--primary").trim(), foreground: css.getPropertyValue("--primary-foreground").trim() };
      });
      expect(primary).toEqual({ background: themeRegistry[brand][mode]["--primary"], foreground: themeRegistry[brand][mode]["--primary-foreground"] });
      await capture(`${screen}-${brand}-${mode}`);
    }
  }
  await writeFile(`${evidence}/axe-results.json`, JSON.stringify(results, null, 2) + "\n");
  expect(errors).toEqual([]);
});
