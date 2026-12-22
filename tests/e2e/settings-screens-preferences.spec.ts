import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings phase 3: General preferences (ministry/general, backed setting only: Ministry time zone). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };
const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");

for (const scheme of ["light", "dark"] as const) {
  test(`General preferences shows only backed settings and passes axe, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await expect(dialog(page)).toBeVisible();
    await expect(content(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);

    await expect(content(page).getByRole("heading", { name: "Regional settings", exact: true })).toBeVisible();
    const generalRow = content(page).getByRole("button", { name: /^General preferences/ });
    await expect(generalRow).toBeVisible();
    await expect(generalRow).toContainText("UTC");

    await generalRow.click();
    await expect(page).toHaveURL(/settings=ministry(%2F|\/)general/);
    await expect(page.getByTestId("settings-back-bar").getByRole("heading", { name: "General preferences" })).toBeVisible();
    await expect(content(page).getByRole("heading", { name: "Regional preferences", exact: true })).toBeVisible();
    await expect(content(page).getByLabel("Ministry time zone")).toHaveValue("UTC");

    // The reference's rows with nothing behind them yet keep their place, say so, and offer nothing to press.
    for (const [id, label] of [["currency", "Default currency"], ["defaultLanguage", "Default language"], ["dateFormat", "Date format"], ["weekStart", "First day of the week"], ["landingPage", "Default landing page"], ["suggestions", "Getting started suggestions"]]) {
      const row = content(page).locator(`[data-settings-row="soon-${id}"]`);
      await expect(row).toContainText(label);
      await expect(row).toContainText("Coming soon");
      expect(await row.evaluate((node) => node.tagName)).toBe("DIV");
    }
    for (const hidden of ["Push notifications", "Delete ministry"]) await expect(content(page).getByText(hidden, { exact: false })).toHaveCount(0);

    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `general preferences ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `general preferences ${scheme} horizontal scroll`).toBe(true);
    if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-preferences-390-${scheme}.png`, animations: "disabled" }); }
  });
}

test("General preferences saves Ministry time zone and reflects it on Ministry profile", async ({ page }) => {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people?settings=ministry/general`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dialog(page)).toBeVisible();

  const select = content(page).getByLabel("Ministry time zone");
  await expect(select).toHaveValue("UTC");
  await select.selectOption("Europe/Bucharest");
  await expect.poll(async () => (await (await page.request.get("/api/workspaces")).json()).find((w: { tenantId: string; timeZone: string }) => w.tenantId === tenant)?.timeZone).toBe("Europe/Bucharest");

  await page.reload();
  await expect(content(page).getByLabel("Ministry time zone")).toHaveValue("Europe/Bucharest");

  await page.getByTestId("settings-back-bar").getByRole("button", { name: "Ministry details" }).click();
  await expect(page).toHaveURL(/settings=ministry$/);
  await expect(content(page).getByRole("button", { name: /^General preferences/ })).toContainText("Europe/Bucharest");
});

test("the reference's other rows: IDs that copy, Coming soon formats and referral choices, and the church's discovery group", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const rowOf = (id: string) => content(page).locator(`[data-settings-row="${id}"]`);
  const go = async (screen: string) => { await page.goto(`/workspaces/${tenant}/crm/people?settings=${screen}`); await expect(page.locator("[data-hydrated=true]")).toBeVisible(); await expect(dialog(page)).toBeVisible(); };
  const soon = async (ids: string[]) => { for (const id of ids) await expect(rowOf(`soon-${id}`)).toContainText("Coming soon"); };
  const copied = () => page.evaluate(() => navigator.clipboard.readText());

  await go("ministry");
  await rowOf("ministry-id").getByRole("button", { name: "Copy Ministry ID" }).click();
  expect(await copied()).toBe(tenant);
  await go("account");
  await rowOf("account-id").getByRole("button", { name: "Copy Account ID" }).click();
  expect(await copied()).toMatch(/^[\w-]{8,}$/);
  await go("account/language"); await soon(["dateFormat", "timeFormat", "weekStart"]);
  await go("notifications"); await soon(["emailFrequency"]);
  await go("privacy/data"); await soon(["requestCorrection"]);
  await go("connections/referrals"); await soon(["referralNotifications", "acceptReferrals"]);
  await go("ministry/public"); await soon(["churchDirectory"]);
  await rowOf("locations").click();
  await expect(page).toHaveURL(/settings=ministry(%2F|\/)locations/);
});
