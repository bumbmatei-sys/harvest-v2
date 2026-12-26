import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { startMinistry } from "./helpers/ministry";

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

  // A switch while the page is still loading (its scripts held back) shows once it has loaded.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/_next\/.*\.js/, async (route) => { await held; await route.continue(); });
  await page.reload({ waitUntil: "commit" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  release();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.unroute(/\/_next\/.*\.js/);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");

  await page.evaluate(() => localStorage.setItem("harvest-color-mode", "light"));
  await page.reload();
  await expect(page.locator("[data-saved-phone]")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await expect(root).toHaveAttribute("data-theme", "light");
});

// The same in the two phone shells that have no theme control of their own: a ministry page, and a personal page drawn with the phone dock only.
test("ministry and phone-dock pages follow the system theme live", async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ colorScheme: "light" });
  await signIn(page);
  await startMinistry(page, "Theme follow ministry");
  const ministry = page.url();
  for (const address of [ministry, "/bible"]) {
    await page.goto(address);
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(root).toHaveAttribute("data-theme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(root).toHaveAttribute("data-theme", "light");
  }
});
