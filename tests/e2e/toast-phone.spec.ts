import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The shared toaster on a phone sits above the dock, so it never covers the header's search and ••• or the dock. Synthetic data only.
test("a phone toast sits above the dock and keeps the header clear", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: "Call the new family", assigneeUserId: me } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const shot = (name: string) => page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-${name}.png` });
  const main = page.locator("main"), dock = page.locator("[data-phone-dock]"), toast = page.locator("[data-sonner-toast]").first();
  await expect(dock).toBeVisible();
  await main.getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await expect.poll(async () => { const a = await toast.boundingBox(), b = await dock.boundingBox(); return a!.y + a!.height <= b!.y && a!.y > 422; }).toBe(true);
  await page.waitForTimeout(600);
  await shot("above-dock");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(main.getByRole("checkbox").first()).not.toBeChecked();
  // With a sheet open its buttons hold the bottom, so a toast goes to the top.
  await main.locator("[data-task-row-open]").first().click();
  const sheet = page.getByRole("dialog", { name: "Task" });
  await sheet.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByText("Task deleted")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await main.locator("[data-task-row-open]").first().click();
  await expect(sheet).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--toast-phone-bottom"))).toContain("100dvh");
});
