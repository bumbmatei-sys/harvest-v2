import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
const title = "Settings";

// The words of the parts that open later (Settings, the + forms) are not in any page; they arrive with the part.
test("Settings and the + forms bring their own words; a page does not carry them", async ({ page }) => {
  test.setTimeout(300_000);
  const missing: string[] = [];
  page.on("console", (message) => { if (/MISSING_MESSAGE|IntlError/.test(message.text())) missing.push(message.text().slice(0, 200)); });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const html = await (await page.request.get(`/workspaces/${tenant}/home`)).text();
  expect(html).not.toContain('\\"SettingsScreens\\"');
  expect(html).not.toContain('\\"QuickCreate\\"');
  await page.goto(`/workspaces/${tenant}/home`);
  await page.waitForLoadState("networkidle");
  await page.goto(`/workspaces/${tenant}/home?settings=ministry`);
  await expect(page.getByRole("dialog", { name: title })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("dialog")).not.toContainText(/SettingsDialog\.|SettingsScreens\./);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/workspaces/${tenant}/home`);
  const create = page.locator("[data-sidebar-create]");
  await expect.poll(() => create.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  for (const kind of ["person", "gift", "community"]) {
    await page.goto(`/workspaces/${tenant}/home`);
    await expect.poll(() => create.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await create.click();
    await page.locator(`[data-create-kind="${kind}"]`).click();
    const form = page.locator(`[data-quick-create="${kind}"]`);
    await expect(form).toBeVisible({ timeout: 120_000 });
    await expect(form, kind).not.toContainText(/QuickCreate\.|Crm\.|Fundraising\.|ManualGiving\./);
  }
  expect(missing).toEqual([]);
});
