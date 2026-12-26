import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

// Settings phase 3: Connections holds the social accounts and a Churches group (Church network for owners); the old church-network link still lands on its screen. 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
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

// Releases this spec's fake accounts when it ends (see helpers/social-accounts.ts).
const releaseAfter = releaseSocialConnectionsAfterEach();

for (const scheme of ["light", "dark"] as const) {
  test(`Connections lists the Churches group, opens the church network and keeps the old link, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(120_000);
    const network = scheme === "light" ? "Instagram" : "Facebook"; // a synthetic account ref links once per server
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    releaseAfter(tenant);
    await open(page, tenant, "connections");
    await expect(content(page).getByRole("heading", { name: "Churches" })).toBeVisible();
    // Social media: one row per network; Connect links a synthetic account, then the row says Connected and opens that network's account.
    await expect(content(page).getByText("Social media", { exact: true })).toBeVisible();
    await expect(content(page).getByRole("button", { name: "Add test account" })).toHaveCount(0);
    await content(page).getByRole("button", { name: new RegExp(`^${network}`) }).click();
    await page.getByRole("alertdialog", { name: "Add test account" }).getByRole("button", { name: "Add", exact: true }).click();
    await expect(content(page).getByRole("button", { name: new RegExp(`^${network}.*Connected`) })).toBeVisible();
    await audit(page, "connections", scheme);
    await content(page).getByRole("button", { name: new RegExp(`^${network}`) }).click();
    await expect(page).toHaveURL(new RegExp(`settings=connections(%2F|/)social(%2F|/)${network.toLowerCase()}`));
    await expect(content(page).getByTestId("accounts-list").locator("[data-account]")).toHaveCount(1);
    await page.getByTestId("settings-back-bar").getByRole("button").first().click();
    await expect(content(page).getByRole("button", { name: new RegExp(`^${network}.*Connected`) })).toBeVisible();
    await content(page).getByRole("button", { name: "Church network" }).click();
    await expect(page).toHaveURL(/settings=connections(%2F|\/)network/);
    await expect(content(page).locator("[data-church-network-panel]")).toBeVisible();
    await audit(page, "connections-network", scheme);
    await open(page, tenant, "churchNetwork");
    await expect(content(page).locator("[data-church-network-panel]")).toBeVisible();
    if (scheme === "dark") return;
    // An admin has no church network: the old link and the screen key show no panel and no row.
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), admin = await context.newPage();
    const email = await signIn(admin);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "admin" } })).status()).toBe(200);
    await admin.goto(`/workspaces/${tenant}/crm/people?settings=connections/network`);
    await expect(dialog(admin)).toBeVisible();
    await expect(admin.locator("[data-church-network-panel]")).toHaveCount(0);
    await expect(dialog(admin).getByRole("button", { name: "Church network" })).toHaveCount(0);
    await context.close();
  });
}
