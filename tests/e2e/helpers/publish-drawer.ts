import { expect, type Page } from "@playwright/test";

/** Opens the article's Publish drawer (the header button on a computer, the actions menu on a phone) and waits for it to be ready. */
export async function openPublishDrawer(page: Page) {
  const drawer = page.locator("[data-publish-drawer]");
  await expect(page.locator("[data-blog-phone-menu]")).toBeAttached({ timeout: 180_000 });
  // The first tap can land before the page is ready: tap again only while the drawer is still shut.
  await expect(async () => {
    if (!await drawer.isVisible()) {
      const header = page.locator("[data-shell-header-trail]").getByRole("button", { name: "Publish", exact: true });
      if (await header.isVisible()) await header.click({ timeout: 2_000 });
      else { await page.locator("[data-blog-phone-menu]").click({ timeout: 2_000 }); await page.getByRole("menuitem", { name: "Publish", exact: true }).click({ timeout: 2_000 }); }
    }
    await expect(drawer).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  await expect(drawer.locator("[data-blog-state]")).toBeVisible({ timeout: 60_000 });
  // The drawer's two requests compile their routes on a cold server.
  await expect(drawer.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 180_000 });
  return drawer;
}
