import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

test("a map that cannot be downloaded leaves the Churches screen in place and can be tried again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  let fail = true;
  // Only the map's own parts: a file whose address or own code names the pins' layer.
  await page.route("**/_next/static/**/*.js*", async (route) => {
    const response = await route.fetch();
    if (fail && (/maplibre/.test(route.request().url()) || (await response.text()).includes("data-church-cluster"))) return route.abort();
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
