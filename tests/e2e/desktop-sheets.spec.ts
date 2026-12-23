import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// From 1024px nothing opens as a phone drawer: the personal app's reminder and prayer sheets are centred dialogs (founder, 23 Dec 2026).
async function centred(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect.poll(async () => {
    const box = (await dialog.boundingBox())!, view = page.viewportSize()!;
    return box.width <= 448 && Math.abs(box.x + box.width / 2 - view.width / 2) <= 2 && Math.abs(box.y + box.height / 2 - view.height / 2) <= 2;
  }).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
}

test("desktop: reminder and prayer forms open as centred dialogs", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  for (const [path, button] of [["/account/calendar", "New event"], ["/account/prayer", "New prayer"]] as const) {
    await page.goto(path);
    const open = page.getByRole("button", { name: button }).first(), dialog = page.getByRole("dialog");
    await expect(open).toBeVisible();
    // The button is drawn before the page is interactive.
    await expect(async () => { await open.click(); await expect(dialog).toBeVisible({ timeout: 2_000 }); }).toPass();
    await centred(page);
  }
});

// The rule lives in the shared sheet, so a screen that opens a bottom sheet itself follows it too: the project's ••• menu.
test("desktop: a project's options open as a centred dialog, not a full-width sheet", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const workspace = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const project = await page.request.post(`/api/workspaces/${workspace}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Harvest week", type: "conference" } });
  expect(project.status()).toBe(201);
  await page.goto(`/workspaces/${workspace}/campaigns/${(await project.json()).id}`);
  const open = page.locator("[data-project-options]"), dialog = page.getByRole("dialog");
  await expect(async () => { await open.click(); await expect(dialog).toBeVisible({ timeout: 2_000 }); }).toPass();
  await centred(page);
});
