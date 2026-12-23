import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Pin to Home from a person's and a project's ••• (desktop and phone, with Undo), the Pinned group, and Customize Home's order and hide, saved per
// person. Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the new Home body ships with the unified menu");
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
async function axe(page: Page, name: string) {
  await settleForAxe(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} axe`).toEqual([]);
}

test("Pin to Home and Customize Home on desktop and phone", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Synthetic Pin Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  const person = await (await post(page, `${api}/contacts`, { name: "Synthetic Pinned Person", email: `pin-${randomUUID().slice(0, 6)}@example.invalid` })).json() as { id: string };
  const campaign = await (await post(page, `${api}/campaigns`, { name: "Synthetic Pinned Project", type: "local_outreach" }, { "Idempotency-Key": randomUUID() })).json() as { id: string };
  const main = page.locator("main");
  const pinned = main.locator('[data-home-group="pinned"]');
  const menuItem = page.locator("[data-pin-home]");
  const openRecordMenu = async () => {
    await expect(async () => {
      if (!(await menuItem.isVisible())) await page.locator("[data-record-more]:visible").click();
      await expect(menuItem).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
  };

  // A person, from the desktop header's ••• ; Undo takes it back.
  await page.goto(`${root}/crm/people/${person.id}`);
  await openRecordMenu();
  await expect(menuItem).toHaveText("Pin to Home");
  await axe(page, "record menu 1440");
  await menuItem.click();
  await expect(page.getByText("Pinned to Home")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Unpinned from Home")).toBeVisible();
  await openRecordMenu();
  await expect(menuItem).toHaveText("Pin to Home");
  await menuItem.click();
  await expect(page.getByText("Pinned to Home")).toBeVisible();

  // A project, from its options sheet.
  await page.goto(`${root}/campaigns/${campaign.id}`);
  await expect(async () => {
    if (!(await menuItem.isVisible())) await page.locator("[data-project-options]").click();
    await expect(menuItem).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await menuItem.click();
  await expect(page.getByText("Pinned to Home")).toBeVisible();

  await page.goto(`${root}/home`);
  await expect(pinned).toContainText("Synthetic Pinned Person");
  await expect(pinned).toContainText("Synthetic Pinned Project");
  await expect(pinned.getByRole("link", { name: /Synthetic Pinned Person/ })).toHaveAttribute("href", `${root}/crm/people/${person.id}`);

  // Customize Home from the title line: move Pinned to the top and hide Recent.
  const sheet = page.getByRole("dialog");
  await expect(async () => {
    if (!(await sheet.isVisible())) await main.locator("[data-home-customize-button]").click();
    await expect(sheet).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  for (let step = 0; step < 4; step++) await sheet.getByRole("button", { name: "Move Pinned up" }).click();
  await sheet.getByRole("switch", { name: "Show Recent" }).click();
  await axe(page, "customize 1440");
  await page.keyboard.press("Escape");
  const groups = main.locator("[data-home-group] h2");
  await expect(groups).toHaveText(["Pinned", "Favorites", "My work", "Active projects"]);
  // Saved for this person: the same after a reload, and on the phone.
  await expect.poll(async () => (await (await page.request.get(`${api}/home-layout`)).json()).groupOrder?.[0]).toBe("pinned");
  await expect.poll(async () => (await (await page.request.get(`${api}/home-layout`)).json()).hiddenGroups).toEqual(["recent"]);
  await page.reload();
  await expect(groups).toHaveText(["Pinned", "Favorites", "My work", "Active projects"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(groups).toHaveText(["Pinned", "Favorites", "My work", "Active projects"]);

  // The phone's ••• unpins.
  await page.goto(`${root}/crm/people/${person.id}`);
  await openRecordMenu();
  await expect(menuItem).toHaveText("Unpin from Home");
  await menuItem.click();
  await expect(page.getByText("Unpinned from Home")).toBeVisible();
  await page.goto(`${root}/home`);
  await expect(pinned).not.toContainText("Synthetic Pinned Person");

  // Reset goes back to the default groups.
  await expect(async () => {
    if (!(await sheet.isVisible())) await main.locator("[data-home-customize]").click();
    await expect(sheet).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await sheet.locator("[data-home-reset]").click();
  await expect(groups).toHaveText(["Favorites", "My work", "Active projects", "Recent", "Pinned"]);
});
