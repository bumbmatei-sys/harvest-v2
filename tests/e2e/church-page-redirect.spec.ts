import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { settleForAxe } from "./helpers/settle";
import { origin, signIn } from "./helpers/session";

// Where "Your page" is on, the old Ministry page editor is gone: its address opens the page editor and the menu has no entry for it, and a ministry of
// every kind publishes its profile from Settings. Synthetic data only.
test.skip(process.env.HARVEST_LINK_IN_BIO === "disabled", "the earlier editor is still there when \"Your page\" is off (ministry-page.spec.ts)");
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, viewport: { width: 1280, height: 900 } });

test("the old Ministry page address opens Your page, and a ministry that is not a church publishes its profile in Settings", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "ministry_nonprofit", name: "Synthetic Outreach" } })).json()).tenantId as string;
  expect(tenant).toBeTruthy();
  await page.goto(`/workspaces/${tenant}/church-profile`);
  await expect(page).toHaveURL(`/workspaces/${tenant}/link-in-bio`);
  await expect(page.locator(`a[href="/workspaces/${tenant}/church-profile"]`)).toHaveCount(0);

  const published = async () => (await (await page.request.get(`/api/workspaces/${tenant}/profile`)).json()).published as boolean;
  await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry/public`);
  const toggle = page.getByRole("switch", { name: /Publish ministry profile/ });
  await toggle.click();
  await expect.poll(published).toBe(true);
  await toggle.click();
  const ask = page.getByRole("alertdialog", { name: "Unpublish this profile?" });
  await ask.getByRole("button", { name: "Keep published" }).click();
  await expect(toggle).toBeChecked();
  await toggle.click();
  await ask.getByRole("button", { name: "Unpublish" }).click();
  await expect.poll(published).toBe(false);

  // Publish > Pages (U05-06): each page with its state, on a phone and on a desktop, light and dark.
  await mkdir("audit-shots", { recursive: true });
  await page.goto(`/workspaces/${tenant}/pages`);
  await expect(page.locator('[data-publish-page="yourPage"]')).toContainText("Draft");
  await expect(page.locator('[data-publish-page="profile"]')).toContainText("Ministry profile");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${width} ${mode} axe`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width} ${mode} scrolls sideways`).toBe(true);
      await page.screenshot({ caret: "initial", path: `audit-shots/pages-list-${width}-${mode}.png` });
    }
  }
  await page.locator('[data-publish-page="profile"]').click();
  await expect(page).toHaveURL(/pages\?settings=ministry\/public/);
  await expect(page.getByRole("switch", { name: /Publish ministry profile/ })).toBeVisible();
});
