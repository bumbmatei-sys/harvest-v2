import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 2: Notifications (the open ministry's switches under its name, Overrides). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

async function open(page: Page, tenant: string) {
  await page.goto(`/workspaces/${tenant}/crm/people?settings=notifications`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await expect(content(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
  await expect(content(page).getByRole("switch").first()).toBeEnabled();
}

for (const scheme of ["light", "dark"] as const) {
  test(`Notifications names the ministry, saves a switch and passes axe, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await open(page, tenant);
    await expect(content(page).getByRole("heading", { name: "Grace Community Church" })).toBeVisible();
    await expect(content(page).getByText("Changes in this group apply only to this ministry.")).toBeVisible();
    await expect(content(page).getByRole("heading", { name: "Overrides" })).toBeVisible();
    await expect(content(page).getByRole("link", { name: "Community notifications" })).toBeVisible();
    const assignments = content(page).getByRole("switch", { name: "Task assignments" });
    await expect(assignments).toBeChecked();
    await assignments.click();
    await expect.poll(async () => ((await (await page.request.get(`/api/workspaces/${tenant}/notifications/preferences`)).json()) as { preferences: Record<string, boolean> }).preferences.taskAssignments).toBe(false);
    await open(page, tenant);
    await expect(content(page).getByRole("switch", { name: "Task assignments" })).not.toBeChecked();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-notifications-390-${scheme}.png`, animations: "disabled" }); }
  });
}
