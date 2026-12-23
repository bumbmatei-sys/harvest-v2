import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// A personal page follows the device between light and dark while it is open, but only when the person has not chosen Day or Night.
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

test("personal pages follow the system theme live, and keep a chosen one", async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ colorScheme: "light" });
  await signIn(page);
  await page.goto("/account/saved");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(page.locator("[data-saved-phone]")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");

  await page.evaluate(() => localStorage.setItem("harvest-color-mode", "light"));
  await page.reload();
  await expect(page.locator("[data-saved-phone]")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await expect(root).toHaveAttribute("data-theme", "light");
});
