import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The desktop frame (founder, 22 Dec 2026), in both apps: a short page has no scrollbar, and every rail item is reachable (nothing cut off; the rest is under More).
const sizes = [{ width: 1280, height: 720 }, { width: 1440, height: 900 }];

test("desktop frame: short pages fit the screen and the whole rail is reachable", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize(sizes[0]!);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const community = await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name: "Bible Study", slug: `frame-${Date.now()}` } })).json();
  const current = await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json();
  expect((await page.request.post(`/api/workspaces/${tenant}/communities/${community.id}/publish`, { headers, data: { version: current.version, published: true } })).ok()).toBe(true);
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const path of [`/workspaces/${tenant}/crm/people`, "/account/communities", "/account/learning", `/communities/${community.slug}/forum`]) {
      await page.goto(path);
      await expect(page.locator("[data-app-frame]")).toBeVisible();
      await page.waitForTimeout(2_500);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${path} ${size.height} scrolls`).toBeLessThanOrEqual(0);
      // Every rail button lies wholly inside the screen and above the account button.
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-slot="sidebar-content"] [data-slot="sidebar-menu-button"]')]
        .filter((el) => el.closest("nav") && el.getClientRects().length > 0)
        .filter((el) => { const box = el.getBoundingClientRect(), area = el.closest('[data-slot="sidebar-content"]')!.getBoundingClientRect(); return box.bottom > area.bottom + 1 || box.bottom > innerHeight; }).length), { message: `${path} ${size.height} rail` }).toBe(0);
    }
  }
  // The phone's ••• button never shows from 1024px.
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/workspaces/${tenant}/crm/tasks`);
    await expect(page.locator("#main-content h1").first()).toBeAttached();
    await page.waitForTimeout(1_500);
    await expect(page.locator("[data-phone-more]:visible")).toHaveCount(0);
  }
  // A screen too low for the community's rail puts the rest under More.
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto(`/communities/${community.slug}/forum`);
  await page.locator("[data-rail-more]").click();
  await expect(page.getByRole("menuitem").filter({ hasText: "About" })).toBeVisible();
});
