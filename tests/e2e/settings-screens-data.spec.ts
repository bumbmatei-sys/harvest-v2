import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 3: Data and security (Export, Import, Administration with Transfer ownership for the owner). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

async function open(page: Page, tenant: string, key: string) {
  await page.goto(`/workspaces/${tenant}/crm/people?settings=${key}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await expect(content(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
}
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-${name}-390-${scheme}.png`, animations: "disabled" }); }
}

for (const scheme of ["light", "dark"] as const) {
  test(`Data and security lists Export, Import and Administration, exports a file and links to Ownership, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await open(page, tenant, "data");
    for (const name of ["Export", "Import", "Administration"]) await expect(content(page).getByRole("heading", { name, exact: true })).toBeVisible();
    await audit(page, "data", scheme);
    const download = page.waitForEvent("download");
    await content(page).getByRole("button", { name: /^Export people/ }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
    // The other files, in the same list: each answers with its own CSV.
    for (const [name, file] of [["Export projects", "projects"], ["Export events", "events"], ["Export form answers", "form-answers"]] as const) {
      const next = page.waitForEvent("download");
      await content(page).getByRole("button", { name: new RegExp(`^${name}`) }).click();
      expect((await next).suggestedFilename()).toMatch(new RegExp(`^${file}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
    }
    await content(page).getByRole("button", { name: "Transfer ownership" }).click();
    await expect(page).toHaveURL(/settings=members(%2F|\/)ownership/);
    if (scheme === "dark") return;
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), admin = await context.newPage();
    const email = await signIn(admin);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "admin" } })).status()).toBe(200);
    await open(admin, tenant, "data");
    await expect(content(admin).getByRole("heading", { name: "Export", exact: true })).toBeVisible();
    // An admin sees the activity history row only: handing the ministry on and the Danger zone stay the owner's.
    await expect(content(admin).locator('[data-settings-row="audit"]')).toContainText("Coming soon");
    for (const id of ["transfer-ownership", "danger"]) await expect(content(admin).locator(`[data-settings-row="${id}"]`)).toHaveCount(0);
    await context.close();
  });
}
