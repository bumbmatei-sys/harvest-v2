import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 2: Privacy (Personal data screen) and Security (sign-in email opens its screen, sign out). 390 px screenshots when HARVEST_SHOTS_DIR is set.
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
  test(`Privacy and Security pass axe, and the sign-in email row opens its screen, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const email = await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await open(page, tenant, "privacy");
    await expect(content(page).getByRole("heading", { name: "Your information" })).toBeVisible();
    await audit(page, "privacy", scheme);
    // Rows with something behind them open it; the rest keep their place and say so.
    await expect(content(page).getByRole("link", { name: "Serving directory" })).toHaveAttribute("href", "/account/minister");
    await expect(content(page).getByRole("link", { name: "Connected applications" })).toHaveAttribute("href", `/workspaces/${tenant}/mail`);
    await expect(content(page).locator('[data-settings-row="soon-profileVisibility"]')).toContainText("Coming soon");
    await content(page).getByRole("button", { name: "Personal data" }).click();
    await expect(page).toHaveURL(/settings=privacy(%2F|\/)data/);
    await expect(content(page).getByRole("heading", { name: "Your personal information" })).toBeVisible();
    await expect(content(page).getByRole("button", { name: /^Download my data/ })).toContainText("JSON");
    await expect(content(page).getByRole("heading", { name: "Account actions" })).toBeVisible();
    await expect(content(page).getByRole("link", { name: "Delete account" })).toHaveAttribute("href", "/account/delete");
    await expect(content(page).getByRole("button", { name: "Request a correction" })).toBeVisible();
    await expect(content(page).getByRole("button", { name: "Change my account details" })).toBeVisible();
    await audit(page, "privacy-data", scheme);
    await open(page, tenant, "security");
    await expect(content(page).getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await expect(content(page).getByRole("button", { name: "Sign out everywhere" })).toBeVisible();
    await audit(page, "security", scheme);
    await content(page).getByRole("button", { name: new RegExp(`^Sign-in email.*${email.replace(/[.+]/g, "\\$&")}`) }).click();
    await expect(page).toHaveURL(/settings=account(%2F|\/)email/);
    await expect(content(page).getByRole("heading", { name: "Email address" })).toBeVisible();
  });
}

async function database(statement: string, id: string) {
  const admin = new Client({ connectionString: (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8")).trim() });
  await admin.connect();
  await admin.query(statement, [id]).finally(() => admin.end());
}

test("with a community, profile visibility and who can message open the community's own screens", async ({ page }) => {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `privacy-${Date.now().toString(36)}`;
  const community = await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name: "Neighbours", slug } })).json() as { id: string };
  await database("update communities set status = 'published', visibility = 'listed', allow_open = true where id = $1", community.id);
  expect((await page.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);
  await open(page, tenant, "privacy");
  // Without member messages there is nothing to choose; with them the row opens the member page's Settings, where the switch is.
  await expect(content(page).locator('[data-settings-row="soon-whoMessages"]')).toContainText("Coming soon");
  await database("update communities set dm_policy = 'members', chat_enabled = true where id = $1", community.id);
  await page.reload();
  await expect(content(page).getByRole("link", { name: "Who can message you" })).toHaveAttribute("href", new RegExp(`^/communities/${slug}/members/[^?]+\\?tab=settings$`));
  // The choice itself is there after the tap.
  await content(page).getByRole("link", { name: "Who can message you" }).click();
  await expect(page.getByRole("switch", { name: "Accept messages from members" })).toBeVisible();
  await open(page, tenant, "privacy");
  // Connected applications leaves for the Mail screen; the phone's or browser's Back returns to this screen.
  await content(page).getByRole("link", { name: "Connected applications" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/mail`));
  await page.goBack();
  await expect(page).toHaveURL(/settings=privacy$/);
  await expect(content(page).getByRole("heading", { name: "Your information" })).toBeVisible();
  await content(page).getByRole("button", { name: "Personal profile visibility" }).click();
  await expect(page).toHaveURL(/settings=profile(%2F|\/)communities/);
  await expect(content(page).getByRole("group", { name: "Who can see your profile" })).toBeVisible();
});
