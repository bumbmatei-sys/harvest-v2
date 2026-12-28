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
  // The close X is inside the message at its end, a 44px target, with nothing hanging outside and clear of the icon and words.
  const close = (await toast.locator("[data-close-button]").boundingBox())!, icon = (await toast.locator("[data-icon]").boundingBox())!;
  const own = (await toast.boundingBox())!, words = (await toast.locator("[data-content]").boundingBox())!;
  expect(close.width).toBeGreaterThanOrEqual(44);
  expect(close.height).toBeGreaterThanOrEqual(44);
  expect(close.x).toBeGreaterThanOrEqual(Math.max(icon.x + icon.width, words.x + words.width) - 1);
  expect(close.x + close.width).toBeLessThanOrEqual(own.x + own.width + 0.5);
  expect(close.y).toBeGreaterThanOrEqual(own.y - 0.5);
  expect(close.y + close.height).toBeLessThanOrEqual(own.y + own.height + 0.5);
  // With the keyboard up, or the dock's app grid open, the message moves to the top.
  const atTop = () => expect.poll(async () => (await toast.boundingBox())!.y < 422);
  await page.evaluate(() => { Object.defineProperty(window.visualViewport!, "height", { configurable: true, get: () => 400 }); window.visualViewport!.dispatchEvent(new Event("resize")); });
  await atTop().toBe(true);
  await page.evaluate(() => { delete (window.visualViewport as unknown as { height?: number }).height; window.visualViewport!.dispatchEvent(new Event("resize")); });
  await atTop().toBe(false);
  await page.locator("[data-app-dock]").getByRole("button", { name: "Open applications" }).click();
  await atTop().toBe(true);
  await page.keyboard.press("Escape");
  await page.locator("[data-app-dock]").getByRole("button", { name: "Open applications" }).waitFor();
  await atTop().toBe(false);
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(main.getByRole("checkbox").first()).not.toBeChecked();
  // With a sheet open its buttons hold the bottom: the messages are at the top, each one wholly on screen, a refusal as long as any included.
  await page.route("**/undo-completion", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "The next task in this series has changed, so this was not undone." }) }));
  await main.getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await page.getByRole("button", { name: "Undo" }).first().click();
  const refusal = page.locator("[data-sonner-toast]").filter({ hasText: "has changed" });
  await expect(refusal).toBeVisible();
  await page.getByRole("navigation", { name: "Show tasks" }).waitFor();
  await page.locator("main [data-phone-more]").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(async () => { const box = await refusal.boundingBox(); return !!box && box.y >= 0 && box.y + box.height <= 422 && box.x >= 0 && box.x + box.width <= 390; }).toBe(true);
  await page.waitForTimeout(600);
  await shot("sheet-open");
  // A tall panel: the message starts under its title and close button, never over them.
  expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: "Visit the hospital", assigneeUserId: me } })).ok()).toBe(true);
  await page.reload();
  await main.getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await page.locator("main [data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: /^(New|Add) task$/ }).click();
  // A short screen, so the form reaches the top as the tall panels do. Shortened only now: on the short screen the message, which takes presses, would lie over the button.
  await page.setViewportSize({ width: 390, height: 520 });
  const panel = page.getByRole("dialog").last(), message = page.locator("[data-sonner-toast]").filter({ hasText: "Task completed" }).first();
  const title = panel.getByRole("heading", { name: /^(New|Add) task$/ });
  await expect(title).toBeVisible();
  await expect.poll(async () => (await title.boundingBox())!.y, "the panel reaches the top").toBeLessThan(140);
  await expect.poll(async () => {
    const box = await message.boundingBox(), head = await title.boundingBox();
    return !!box && !!head && box.y >= head.y + head.height;
  }).toBe(true);
  await page.waitForTimeout(600);
  await shot("tall-panel");
});

test("a phone editor without a dock keeps its save bar uncovered", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const created = await (await page.request.post(`/api/workspaces/${tenant}/blog/posts`, { headers: { origin }, data: {} })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/blog/${created.id}`);
  const title = page.getByRole("textbox", { name: "Title" }).first(), save = page.getByRole("button", { name: "Save", exact: true });
  await title.fill("Sunday notes");
  await save.click();
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toBeVisible();
  await title.fill("Sunday notes, again");
  await expect(save).toBeVisible();
  const back = page.locator('[data-phone-back], [data-testid="phone-detail-back"]').first();
  await expect.poll(async () => {
    const a = await toast.boundingBox(), b = await save.boundingBox(), c = await back.boundingBox();
    return !!a && !!b && !!c && a.y + a.height <= b.y && a.y < 200 && a.y >= c.y + c.height;
  }).toBe(true);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-editor.png` });
});
