import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

test("a map that cannot be downloaded leaves the Churches screen in place and can be tried again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  let fail = true;
  await page.route("**/_next/static/chunks/**/*.js*", async (route) => {
    const response = await route.fetch();
    if (fail && (await response.text()).includes("maplibre")) return route.abort();
    await route.fulfill({ response });
  });
  await page.goto("/account/churches");
  const failed = page.locator("[data-map-failed]");
  await expect(failed).toContainText("Couldn't load the map");
  await expect(page.locator("[data-church-list]").getByRole("searchbox")).toBeVisible();
  fail = false;
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(failed).toHaveCount(0);
  await expect(page.locator("[data-church-map-all] canvas").first()).toBeAttached();
});
