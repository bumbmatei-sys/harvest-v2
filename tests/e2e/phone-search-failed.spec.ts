import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A search that could not reach the records says so and can be tried again, never a list that only looks as if nobody matched. Synthetic data only.
test("phone search says when the records could not be searched, and tries again", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Ana Example", email: "ana@example.test" } })).status()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/home`, { timeout: 120_000 });
  await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });
  let down = true;
  await page.route("**/api/workspaces/*/search?**", (route) => (down ? route.abort() : route.continue()));
  await page.locator("[data-phone-search]").click();
  const sheet = page.locator("[data-phone-search-menu]");
  await sheet.getByRole("combobox").fill("Ana");
  await expect(sheet.locator("[data-search-failed]")).toContainText("Couldn't search your records.", { timeout: 30_000 });
  down = false;
  await sheet.getByRole("button", { name: "Try again" }).click();
  await expect(sheet.locator('[data-search-group="records"]')).toContainText("Ana Example", { timeout: 30_000 });
  await expect(sheet.locator("[data-search-failed]")).toHaveCount(0);
});
