import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 2: Help (Frequently asked questions, Getting started). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-${name}-390-${scheme}.png`, animations: "disabled" }); }
}

for (const scheme of ["light", "dark"] as const) {
  test(`Help opens the questions and Getting started, and passes axe, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/crm/people?settings=help`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(content(page).getByRole("heading", { name: "Get help" })).toBeVisible();
    await audit(page, "help", scheme);
    await content(page).getByRole("button", { name: "Frequently asked questions" }).click();
    await expect(page).toHaveURL(/settings=help(%2F|\/)faq/);
    await expect(content(page).getByRole("heading", { name: "Harvest accounts" })).toBeVisible();
    await content(page).getByRole("button", { name: "Can I join more than one community?" }).click();
    await expect(content(page).getByText("Join as many as you like from Discover.")).toBeVisible();
    await audit(page, "help-faq", scheme);
    await page.goto(`/workspaces/${tenant}/crm/people?settings=help/start`);
    await expect(content(page).getByRole("button", { name: "Explore ministry settings" })).toBeVisible();
    await audit(page, "help-start", scheme);
    await content(page).getByRole("button", { name: "Manage notifications" }).click();
    await expect(page).toHaveURL(/settings=notifications/);
  });
}
