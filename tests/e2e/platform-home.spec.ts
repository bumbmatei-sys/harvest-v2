import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";
import { settleForAxe } from "./helpers/settle";
import AxeBuilder from "@axe-core/playwright";

// /platform opens the team's Home, with the side menu: the neutral 404 for everyone else, and a Helper is not offered the pages for Admins.
test("the staff home: 404 for a visitor and a member of the public; the menu gives each role its pages", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/platform"))!.status()).toBe(404);
  const email = `staff-home-${randomUUID()}@example.test`;
  await signIn(page, email);
  expect((await page.goto("/platform"))!.status()).toBe(404);
  const admin = await discoverAdmin();
  try {
    await admin.grantStaff(email, "helper");
    await page.goto("/platform");
    await expect(page).toHaveURL(/\/platform\/home$/);
    const menu = page.getByRole("navigation", { name: "Harvest team pages" });
    await expect(menu.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Churches", "Directory reports", "Team", "History"]) await expect(menu.getByRole("link", { name, exact: true })).toHaveCount(0);
    await admin.grantStaff(email, "admin");
    await page.reload();
    for (const name of ["Churches", "Ways to give", "Reading plans", "Directory reports", "History"]) await expect(menu.getByRole("link", { name, exact: true })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Team", exact: true })).toHaveCount(0);
    // Every page offered opens, with the menu beside it and no row leading to a 404.
    const links = await menu.getByRole("link").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")!));
    expect(links.length).toBeGreaterThan(3);
    for (const href of links) {
      expect((await page.goto(href))!.status(), href).toBe(200);
      await expect(page.getByRole("navigation", { name: "Harvest team pages" }), href).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }), href).toHaveCount(1);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, href).toEqual([]);
      if (process.env.TEAM_SHOTS) await page.screenshot({ path: `${process.env.TEAM_SHOTS}/frame${href.replaceAll("/", "-")}.png` });
    }
    // On a phone the back button leads to Home, which lists the staff pages.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/platform/reading-plans");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/platform\/home$/, { timeout: 180_000 });
    await expect(page.locator("[data-staff-waiting]").getByRole("link", { name: /Reported giving pages/ })).toBeVisible();
  } finally { await admin.end(); }
});
