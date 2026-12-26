import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The desktop ministry menu (founder, 22 Dec 2026): the ministry's name opens the switcher, and Search opens from its row and with Ctrl/Cmd+K.
test("ministry menu: name and switcher at the top, search by button and keyboard", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Person Example" } });
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "Idempotency-Key": crypto.randomUUID() }, data: { name: "Person outreach", type: "custom_project" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const header = page.locator("[data-ministry-header]");
  await expect(header).toContainText("Grace Community Church");
  await header.click();
  await expect(page.getByRole("menuitem", { name: /Grace Community Church/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator("[data-desktop-search]").click();
  const box = page.getByRole("dialog");
  await box.getByRole("combobox").fill("Person Exa");
  await expect(box.locator('[data-search-kind="person"]')).toContainText("Person Example");
  // Projects are found too, in the same rows.
  await box.getByRole("combobox").fill("Person");
  await expect(box.locator('[data-search-kind="project"]')).toContainText("Person outreach");
  await page.screenshot({ path: "audit-shots/desktop-search-records.png" });
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);

  await page.keyboard.press("Control+k");
  await box.getByRole("combobox").fill("Projects");
  await box.locator('[data-search-group="apps"] a').first().click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/campaigns`));
  await expect(box).toHaveCount(0);
});
