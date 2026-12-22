import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The personal tool screens against the navigation reference: one header band with the search, at 390px in light and dark. Screenshots are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("Events, Notes, Learning, Library and Communities share the tool header", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir("audit-shots", { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  for (const [name, path, title, search] of [["events", "/account/events", "Events", "Search events"], ["notes", "/account/notes", "Notes", "Search notes"], ["learning", "/account/learning", "Learning", "Search your learning"],
    ["library", "/account/resources", "Library", "Search resources"], ["communities", "/account/communities", "Communities", "Search communities"]] as const) {
    await page.goto(path);
    await expect(page.locator("[data-free-phone-header] [data-phone-destination]")).toHaveText(title);
    await expect(page.getByRole("searchbox", { name: search })).toBeVisible();
    for (const value of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
      await page.evaluate((theme) => { const root = document.documentElement; root.dataset.theme = theme; root.classList.toggle("dark", theme === "dark"); }, value);
      await settleForAxe(page);
      expect.soft(await smallTouchTargets(page, { scope: "main", heightOnly: true }), `${name} ${value} targets under 44px`).toEqual([]);
      const result = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${value} axe`).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${value} sideways`).toBe(true);
      await page.screenshot({ path: `audit-shots/personal-${name}-390-${value}.png` });
    }
  }
});
