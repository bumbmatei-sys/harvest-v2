import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The account menu's plan row is a menu item from the start: while the plan is still loading it must say so to a screen reader.
test("account menu: the plan row has a name while the plan loads", async ({ page }) => {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.route(`**/api/workspaces/${tenant}/plan`, () => undefined);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Loading your plan" })).toBeVisible();
});
