import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Harvest Mobile M21 (founder approval of 11 Dec 2026, area 9, reuse only): the phone Settings list's Notifications group (Eden 38) gains one switch per
// area after the task reminders, stored by the existing area preferences route. At 390 and 360, light and dark (axe, 44px targets, no sideways scroll);
// a member sees no Ministry admin switch; desktop 1440 keeps the side list with no Notifications group. The app icon and assistant language rows are not
// built (founder: a web app limit; the language waits for M9). Synthetic data only. Screenshots go to M21_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const dir = process.env.M21_SHOTS ?? "test-results/m21-shots";
const headers = { origin };
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const group = (page: Page, id: string) => settings(page).locator(`[data-settings-group="${id}"]`);
const row = (page: Page, id: string) => settings(page).locator(`[data-settings-row="${id}"]`);
const labels = (page: Page) => group(page, "notifications").locator("[data-slot=item-title]").allInnerTexts();

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone = true) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-settings-dialog]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
async function ready(page: Page) { await expect(page.locator("[data-hydrated=true]")).toBeVisible(); }
async function areas(page: Page, tenant: string) {
  return (await (await page.request.get(`/api/workspaces/${tenant}/notifications/preferences`)).json()).preferences as Record<string, boolean>;
}
async function member(browser: Browser, owner: Page, tenant: string) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Ruth Member", locale: null, cityRegion: null } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "member" } })).status()).toBe(200);
  return { page, context };
}

test("M21 on phones: notification switches per area in the Settings list; member and desktop", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${root}/crm/people?settings=notifications`); await ready(page);
    await expect(settings(page).locator("[data-settings-notifications]")).toBeVisible();
    await expect(row(page, "area-volunteers").getByRole("switch")).toBeEnabled();
    const names = await labels(page);
    expect(names.slice(0, 2)).toEqual(["Task due reminders", "Overdue task reminders"]);
    // An owner reads every area; each switch shows only where its feature is on in this run.
    expect(names.slice(2).filter((name) => ["Task assignments", "Volunteers", "Ministry admin"].includes(name))).toEqual(["Task assignments", "Volunteers", "Ministry admin"]);
    // The reference's other ministry rows are listed after the switches, with nothing to press yet.
    const later = ["New contacts and responses", "Follow-up reminders", "Donations", "Project updates"];
    expect(names.slice(2).every((name) => ["Communities", "Office", "Social", "Task assignments", "Volunteers", "Ministry admin", ...later].includes(name))).toBe(true);
    // No app icon or assistant language rows (founder defaults).
    await expect(settings(page).getByText(/App icon|language/i)).toHaveCount(0);
    for (const id of ["area-taskAssignments", "area-volunteers", "area-ministryAdministration"]) expect((await row(page, id).boundingBox())!.height, id).toBeGreaterThanOrEqual(44);
    await group(page, "notifications").scrollIntoViewIfNeeded();
    await audit(page, `settings-${width}`);
  }

  // A switch: Volunteers off, stored by the area route, still off after a reload, then on again by tapping anywhere on the row.
  const volunteers = () => row(page, "area-volunteers").getByRole("switch");
  await expect(volunteers()).toBeChecked();
  await volunteers().click();
  await expect(volunteers()).not.toBeChecked();
  await expect.poll(async () => (await areas(page, tenant)).volunteers).toBe(false);
  expect((await areas(page, tenant)).office).toBe(true);
  await page.reload(); await ready(page);
  await expect(volunteers()).not.toBeChecked();
  await group(page, "notifications").scrollIntoViewIfNeeded();
  await audit(page, "settings-volunteers-off-390");
  await row(page, "area-volunteers").click({ position: { x: 60, y: 20 } });
  await expect(volunteers()).toBeChecked();
  await expect.poll(async () => (await areas(page, tenant)).volunteers).toBe(true);

  // A member: reminders and their own areas; no Ministry admin switch.
  const ruth = await member(browser, page, tenant);
  await ruth.page.goto(`${root}/crm/people?settings=notifications`); await ready(ruth.page);
  await expect(row(ruth.page, "area-volunteers").getByRole("switch")).toBeEnabled();
  expect(await labels(ruth.page)).not.toContain("Ministry admin");
  await audit(ruth.page, "settings-member-390");
  await ruth.context.close();

  // Desktop 1440: the side list and the first section, no phone list or Notifications group.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/crm/people?settings=home`); await ready(page);
  await expect(settings(page).getByRole("navigation", { name: "Settings sections" })).toBeVisible();
  await expect(group(page, "notifications")).toHaveCount(0);
  await audit(page, "settings-1440", false);
  expect(errors).toEqual([]);
});
