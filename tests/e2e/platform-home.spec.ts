import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";
import { settleForAxe } from "./helpers/settle";
import AxeBuilder from "@axe-core/playwright";

// /platform opens the first staff page, with the side menu: the neutral 404 for everyone else, and a Helper is not offered the pages for Admins.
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
    await expect(page).toHaveURL(/\/platform\/help$/);
    const menu = page.getByRole("navigation", { name: "Harvest team pages" });
    await expect(menu.getByRole("link", { name: "Problems and ideas" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Churches", "Directory reports"]) await expect(menu.getByRole("link", { name })).toHaveCount(0);
    await admin.grantStaff(email, "admin");
    await page.reload();
    for (const name of ["Churches", "Ways to give", "Reading plans", "Directory reports"]) await expect(menu.getByRole("link", { name })).toBeVisible();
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
    // On a phone the menu opens from its button.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/platform/reading-plans");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Open the menu" }).click();
    await expect(page.getByRole("link", { name: "Ways to give" })).toBeVisible();
    if (process.env.TEAM_SHOTS) await page.screenshot({ path: `${process.env.TEAM_SHOTS}/frame-phone-menu.png` });
  } finally { await admin.end(); }
});
