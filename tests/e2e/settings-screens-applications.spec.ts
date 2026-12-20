import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 3: Applications (the per-module setup pages, with the reference's intro line). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

for (const scheme of ["light", "dark"] as const) {
  test(`Applications shows the intro and each module's setup link, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/crm/people?settings=modules`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("settings-back-bar").getByRole("heading", { name: "Applications" })).toBeVisible();
    await expect(content(page).getByText("Configure the tools your ministry uses. Each module has one place for its defaults.")).toBeVisible();
    await expect(content(page).getByText("Ministry tools", { exact: true })).toBeVisible();
    await content(page).getByRole("button", { name: /^People/ }).click();
    await expect(page).toHaveURL(/settings=modules(%2F|\/)crm/);
    await expect(content(page).getByRole("link", { name: "CRM fields", exact: true })).toBeVisible();
    await expect(content(page).getByRole("link", { name: "Pipeline settings", exact: true })).toBeVisible();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-applications-390-${scheme}.png`, animations: "disabled" }); }
  });
}
