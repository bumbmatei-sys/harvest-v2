import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";

async function expectActionSizes(page: Page, width: number) {
  // 44px below 1024px; from 1024px 36px, inside the compact density region too (phones only, founder 4 Dec 2026). Below 1024px the phone menu
  // (founder default, 4 Dec 2026) replaces the sidebar toggle, so its round buttons (search, back, +) are the shell's icon actions there.
  const expected = width < 1024 ? 44 : 36;
  const actions = page.locator(width < 1024 ? '[data-size="icon-responsive"]:visible, [data-round]:visible' : '[data-size="icon-responsive"]:visible');
  expect(await actions.count()).toBeGreaterThan(0);
  for (const action of await actions.all()) {
    const box = await action.boundingBox();
    // The collapsed sidebar is the labelled rail: its foot's buttons are the rail's 40px circles (founder, 22 Dec 2026).
    const size = await action.evaluate((el) => Boolean(el.closest('[data-collapsible="icon"] [data-slot="sidebar-footer"]'))) ? 40 : expected;
    expect(box?.width).toBe(size);
    expect(box?.height).toBe(size);
  }
}

test("Studio foundation: shared CRM and Connect shell across responsive modes", async ({ page }) => {
  test.setTimeout(240000);
  await mkdir('/tmp/studio-foundation', { recursive: true });
  await signIn(page);
  const response = await page.request.post('/api/workspaces', { headers: { origin }, data: { audience: 'church', name: 'Hope Community' } });
  expect(response.status()).toBe(201);
  const base = `/workspaces/${(await response.json()).tenantId}`;
  const campaign = await page.request.post(`/api${base}/campaigns`, { headers: { origin, 'Idempotency-Key': randomUUID() }, data: { name: 'Welcome Evening', type: 'conference' } });
  expect(campaign.status()).toBe(201);
  const connect = `${base}/campaigns/${(await campaign.json()).id}/connect`;
  for (const mode of ['light', 'dark']) for (const width of [360, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base + '/crm/people');
    await page.evaluate(value => localStorage.setItem('harvest-color-mode', value), mode);
    await page.reload();
    for (const [name, path] of [['crm', base + '/crm/people'], ['connect', connect]]) {
      await page.goto(path);
      await expect(page.locator('[data-hydrated=true]')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
      await expectActionSizes(page, width);
      await page.screenshot({ path: `/tmp/studio-foundation/${name}-${width}-${mode}.png` });
    }
    const trigger = page.locator('[data-shell-header] [data-sidebar=trigger]');
    if (width < 1024) {
      // Below 1024px the phone menu (founder default, 4 Dec 2026) replaces the sidebar drawer: no toggle, bottom tabs of 44px or more.
      await expect(trigger).toBeHidden();
      // The Connect page is a full-screen detail page (back button, no tabs); the CRM list carries the bottom tabs.
      await expect(page.locator('[data-shell-header] [data-phone-back]')).toBeVisible();
      await page.goto(base + '/crm/people');
      const tabs = page.getByRole('navigation', { name: 'Main menu' });
      await expect(tabs).toBeVisible();
      for (const link of await tabs.getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    } else {
      await trigger.click();
      await expect(page.locator('[data-variant=floating][data-state=collapsed]')).toBeVisible();
      await expectActionSizes(page, width);
      await trigger.click();
      await expect(page.locator('[data-variant=floating][data-state=expanded]')).toBeVisible();
    }
  }
});
