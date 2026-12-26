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
    for (const [id, label] of [["currency", "Default currency"], ["defaultLanguage", "Default language"], ["dateFormat", "Date format"], ["weekStart", "First day of the week"], ["landingPage", "Default landing page"]]) {
      const row = content(page).locator(`[data-settings-row="soon-${id}"]`);
      await expect(row).toContainText(label);
      await expect(row).toContainText("Coming soon");
      expect(await row.evaluate((node) => node.tagName)).toBe("DIV");
    }
    // Getting started is the "Show First steps" switch below, so no row says it is coming.
    await expect(content(page).locator('[data-settings-row="soon-suggestions"]')).toHaveCount(0);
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

async function church(page: Page) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
}
const rowOf = (page: Page, id: string) => content(page).locator(`[data-settings-row="${id}"]`);
async function go(page: Page, tenant: string, screen: string) { await page.goto(`/workspaces/${tenant}/crm/people?settings=${screen}`); await expect(page.locator("[data-hydrated=true]")).toBeVisible(); await expect(dialog(page)).toBeVisible(); }
const soon = async (page: Page, ids: string[]) => { for (const id of ids) await expect(rowOf(page, `soon-${id}`)).toContainText("Coming soon"); };

test("the reference's other rows: IDs that copy, and the church's discovery group", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const tenant = await church(page), copied = () => page.evaluate(() => navigator.clipboard.readText());
  await go(page, tenant, "ministry");
  await rowOf(page, "ministry-id").getByRole("button", { name: "Copy Ministry ID" }).click();
  expect(await copied()).toBe(tenant);
  await go(page, tenant, "account");
  await rowOf(page, "account-id").getByRole("button", { name: "Copy Account ID" }).click();
  expect(await copied()).toMatch(/^[\w-]{8,}$/);
  // Listing in the church directory works, so its row opens the church profile instead of saying Coming soon.
  await go(page, tenant, "ministry/public");
  await rowOf(page, "churchDirectory").click();
  await expect(page).toHaveURL(/settings=ministry(%2F|\/)church/);
  await go(page, tenant, "ministry/public");
  await rowOf(page, "locations").click();
  await expect(page).toHaveURL(/settings=ministry(%2F|\/)locations/);
});

test("Coming soon formats, notification and referral choices", async ({ page }) => {
  const tenant = await church(page);
  for (const [screen, ids] of [["account/language", ["dateFormat", "timeFormat", "weekStart"]], ["notifications", ["emailFrequency", "newContacts", "followUpReminders", "donations", "projectUpdates"]],
    ["privacy/data", ["requestCorrection"]], ["connections/referrals", ["referralNotifications", "acceptReferrals"]]] as const) { await go(page, tenant, screen); await soon(page, [...ids]); }
});

test("module setup lists every module, and the finance, payment, legal and about pages list their rows", async ({ page }) => {
  const tenant = await church(page);
  await go(page, tenant, "modules");
  await expect(content(page).locator('[data-settings-group="tools"] button')).toHaveCount(16);
  await go(page, tenant, "modules/finance"); await soon(page, ["currency", "fiscalYear", "expenseCategories"]);
  await rowOf(page, "financialPreferences").click();
  await soon(page, ["defaultCurrency", "fiscalYear", "defaultFund", "emailReceipts"]);
  await go(page, tenant, "help/soon/payments");
  for (const row of ["bankTransfer", "onlineGiving"]) await expect(rowOf(page, row)).toHaveAttribute("href", `/workspaces/${tenant}/giving/ways-to-give`);
  await go(page, tenant, "help/soon/legal"); await soon(page, ["termsOfService", "privacyPolicy", "guidelines"]);
  await go(page, tenant, "help/soon/about"); await soon(page, ["version"]);
});

test("Sign out on the Settings list asks first", async ({ page }) => {
  const tenant = await church(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, tenant, "home");
  await dialog(page).getByRole("tab", { name: "Personal" }).click();
  const signOut = dialog(page).locator('[data-settings-row="sign-out"]'), ask = page.getByRole("alertdialog", { name: "Sign out?" });
  await signOut.click();
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog(page)).toBeVisible();
  await signOut.click();
  await ask.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/sign-in/);
});

test("Notifications: one Email frequency row, which asks which community when there are several", async ({ page }) => {
  const tenant = await church(page);
  // A row is offered per community the person is an active member of, once it is published.
  for (const name of ["Youth Group", "Prayer Circle"]) {
    const made = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name, slug: `${name.split(" ")[0].toLowerCase()}-${Date.now().toString(36)}` } })).json()) as { id: string };
    const api = `/api/workspaces/${tenant}/communities/${made.id}`, current = (await (await page.request.get(api)).json()) as { version: number };
    expect((await page.request.post(`${api}/publish`, { headers, data: { version: current.version, published: true } })).ok()).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, tenant, "notifications");
  const row = rowOf(page, "email-frequency");
  await expect(row).toHaveCount(1);
  await row.click();
  const choice = page.getByRole("dialog", { name: "Email frequency" });
  await expect(choice.getByRole("link")).toHaveCount(2);
  await expect(choice.getByRole("link", { name: "Youth Group" })).toHaveAttribute("href", /\?tab=settings$/);
  await page.screenshot({ path: "audit-shots/email-frequency-390.png" });
});

test("module rows lead to what exists instead of saying it is coming", async ({ page }) => {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.patch(`/api/workspaces/${tenant}/people-features`, { headers, data: { pipelines: false } })).ok()).toBe(true);
  const open = async (module: string) => {
    await page.goto(`/workspaces/${tenant}/crm/people?settings=modules/${module}`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await expect(content(page).locator(`[data-settings-screen="modules/${module}"]`)).toBeVisible();
  };
  await open("crm");
  await content(page).getByRole("button", { name: /^Pipelines/ }).click();
  await expect(page).toHaveURL(/settings=ministry(%2F|\/)general/);
  await open("publishing");
  await expect(content(page).getByRole("link", { name: /^Require approval/ })).toHaveAttribute("href", `/workspaces/${tenant}/social/accounts`);
  await open("giving");
  await expect(content(page).getByRole("link", { name: /^Bank transfer/ })).toHaveAttribute("href", `/workspaces/${tenant}/giving/ways-to-give`);
});
