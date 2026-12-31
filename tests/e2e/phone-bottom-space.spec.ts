import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Founder phone findings, 30 Dec 2026: a pale bar and empty space at the bottom of phone screens. Room is kept for the bottom bar only where the
// bar is really under the content: not on a full screen that hides it, and not in a sheet that covers it. Synthetic data only.
const shot = async (page: Page, name: string) => {
  const folder = process.env.B1_SHOTS ?? "audit-shots";
  await mkdir(folder, { recursive: true });
  for (const width of [360, 390, 430, 1280]) {
    await page.setViewportSize({ width, height: width > 1024 ? 900 : 844 });
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(400);
      await page.screenshot({ caret: "initial", path: `${folder}/${name}-${width}-${mode}.png` });
    }
  }
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 390, height: 844 });
};
const bottomPadding = (page: Page) => page.locator("[data-shell-content]").evaluate((element) => Number.parseFloat(getComputedStyle(element).paddingBottom));

test("phone: space at the bottom is kept only where the bottom bar is under the content", async ({ page }) => {
  test.setTimeout(400_000);
  const headers = { origin };
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const endpoint = `/api/workspaces/${tenant}/communities`;
  const slug = `grace-${tenant.slice(0, 8)}`;
  const community = await (await page.request.post(endpoint, { headers, data: { name: "Grace Family", slug } })).json();
  const settings = await (await page.request.get(`${endpoint}/${community.id}`)).json();
  expect((await page.request.post(`${endpoint}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);

  // A page with the bar under it keeps the bar's height free.
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-phone-dock]")).toBeVisible();
  await expect.poll(() => bottomPadding(page)).toBeGreaterThanOrEqual(110);

  // A full screen hides the bar, so it keeps only the page's usual margin.
  await page.goto(`/workspaces/${tenant}/services`);
  await expect(page.locator("[data-services-home], [data-builder-screen]").first()).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await shot(page, "full-screen");
  await expect.poll(() => bottomPadding(page)).toBeLessThanOrEqual(16);

  // A sheet covers the bar: its Save bar stays at the sheet's foot, with nothing painted under it.
  await page.goto(`/communities/${slug}/chat`);
  await page.getByRole("button", { name: /new channel/i }).first().click();
  const sheet = page.getByRole("dialog"), bar = sheet.locator('[data-slot="sticky-save-bar"]');
  await sheet.getByLabel("Channel name").fill("Prayer");
  await expect(bar).toBeVisible();
  await page.waitForTimeout(600);
  await shot(page, "sheet-save-bar");
  const gap = () => bar.evaluate((element) => {
    const style = getComputedStyle(element), after = getComputedStyle(element, "::after");
    return { lift: Number.parseFloat(style.bottom), fill: after.content === "none" ? 0 : Number.parseFloat(after.height) || 0 };
  });
  await expect.poll(async () => (await gap()).lift).toBeLessThanOrEqual(8);
  expect((await gap()).fill).toBe(0);
});
