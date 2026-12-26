import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Android's Back (history back) closes a small pop-up before it leaves the page, and closing Customize Home leaves Home where it was. Synthetic data only.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test("Back closes an open pop-up first, and Customize Home does not move the page", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const hydrated = () => expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });

  await page.goto(`/workspaces/${tenant}/crm/people`, { timeout: 120_000 });
  await hydrated();
  await page.goto(`/workspaces/${tenant}/social/publish`, { timeout: 120_000 });
  await hydrated();
  const before = page.url();
  await page.getByRole("button", { name: /^Posting schedule/ }).click();
  const popup = page.locator('[data-slot="popover-content"]');
  await expect(popup).toBeVisible();
  await page.goBack();
  await expect(popup).toHaveCount(0);
  expect(page.url()).toBe(before);

  await page.goto(`/workspaces/${tenant}/home`, { timeout: 120_000 });
  await hydrated();
  const top = () => page.evaluate(() => document.getElementById("main-content")!.scrollTop);
  expect(await top()).toBe(0);
  await page.locator("[data-phone-customize]").click();
  const sheet = page.getByRole("dialog", { name: "Customize Home" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await top()).toBe(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-chrome-hidden", /.*/);
});
