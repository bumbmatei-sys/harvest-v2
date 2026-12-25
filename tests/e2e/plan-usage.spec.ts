import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { pressHidden, unifiedNavOn } from "./helpers/unified-nav";
import { planCatalog, planExtras } from "../../src/lib/plan-catalog";

// Settings > Plan and usage (owners only, 17 Dec 2026): the owner sees the plan, every meter (a meter at warn80 and a full one), and the plan cards;
// a phone sees full-screen rows and each plan's own view; an admin and a member are refused; a plan-limit refusal from a real create action opens
// "Limit reached" (See plans for the owner, a line for everyone else). Synthetic data only; the limit refusal is answered by a route stub because
// enforcement is off on the test server. Desktop 1440 and phone 390, light and dark, axe and 44px checks. Screenshots go to PLAN_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const dir = process.env.PLAN_SHOTS ?? "test-results/plan-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const headers = { origin };
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en")}`;
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const panel = (page: Page) => page.locator("[data-plan-panel]");
const limitDialog = (page: Page) => page.getByRole("dialog", { name: "Limit reached", exact: true });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean, scope: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await mkdir(dir, { recursive: true });
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
async function person(browser: Browser, owner: Page, tenant: string, name: string, role: "admin" | "member") {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role } })).status()).toBe(200);
  return { page, email };
}

test("plan and usage: owner sees usage at warn80 and full, desktop and phone, light and dark; others refused; limit dialog on a create", async ({ page, browser }) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 80)}`));
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}`, api = `/api/workspaces/${tenant}`;

  // Usage on Free: 81 of 100 people (warn80, amber) and the one community the plan allows (full, red).
  for (let n = 0; n < 81; n++) expect((await page.request.post(`${api}/contacts`, { headers, data: { name: `Synthetic person ${n}` } })).status()).toBe(201);
  expect((await page.request.post(`${api}/communities`, { headers, data: { name: "Prayer Circle", slug: "prayer-circle-plan" } })).status()).toBe(201);
  const ben = await person(browser, page, tenant, "Ben Stone", "admin");
  const ana = await person(browser, page, tenant, "Ana Pop", "member");

  // Desktop, 1440: the current plan, the usage cards, then the plan cards.
  await page.goto(`${base}/crm/people?settings=plan`);
  await expect(settings(page)).toBeVisible();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('[data-plan-current]')).toContainText("Free");
  const contacts = panel(page).locator('[data-plan-meter="contacts"]'), communities = panel(page).locator('[data-plan-meter="communities"]');
  await panel(page).getByRole("button", { name: "Show all", exact: true }).click();
  await expect(contacts.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "81");
  await expect(contacts).toContainText("Getting full");
  await expect(contacts).toContainText("81 of 100");
  await expect(communities.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  await expect(communities).toContainText("Full");
  await expect(panel(page).locator('[data-plan-card="free"]')).toContainText("Your plan");
  // Yearly first: the share a month with the year's total beside it, from the catalog; monthly is a switch away.
  const starter = panel(page).locator('[data-plan-card="starter"]');
  await expect(starter).toContainText(`${dollars(planCatalog.starter.price.yearlyCents / 12)} a month`);
  await expect(starter).toContainText(`${dollars(planCatalog.starter.price.yearlyCents)} a year`);
  await starter.getByRole("button").first().click();
  for (const soon of ["Website builder: Coming soon", "Custom domain: Coming soon"]) await expect(starter).toContainText(soon);
  await starter.getByRole("button").first().click();
  await expect(panel(page).locator('[data-plan-card="pro"]')).toContainText("Recommended");
  await panel(page).getByRole("radio", { name: "Monthly" }).click();
  await expect(starter).toContainText(`${dollars(planCatalog.starter.price.monthlyCents)} a month`);
  await panel(page).getByRole("radio", { name: /^Yearly/ }).click();
  // A plan opens in place; the only action is to be told when it opens.
  await starter.getByRole("button", { name: /^Starter/ }).click();
  await starter.getByRole("button", { name: "Tell me when it opens" }).click();
  await expect(starter.getByRole("button", { name: "We’ll tell you when it opens" })).toHaveAttribute("aria-pressed", "true");
  // Switching Month / Year afterwards saves the new choice with the wish.
  const saved = page.waitForRequest((request) => request.method() === "PUT" && request.url().endsWith("/plan-wish"));
  await panel(page).getByRole("radio", { name: "Monthly" }).click();
  expect((await saved).postDataJSON()).toEqual({ plan: "starter", interval: "month" });
  await panel(page).getByRole("radio", { name: /^Yearly/ }).click();
  await expect(panel(page).locator("[data-plan-extras] button")).toHaveCount(0);
  await expect(panel(page).locator("[data-plan-extras]")).toContainText(dollars(planExtras[0].cents));
  expect(await panel(page).locator("a[href*='checkout'], a[href*='billing']").count()).toBe(0);
  expect(await panel(page).innerText()).not.toMatch(/workspace/i);
  await audit(page, "plan-desktop-1440", false, "[data-settings-dialog], [role=dialog]");
  await starter.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${dir}/plan-cards-desktop-1440-light.png` });

  // The owner's profile menu carries the plan line and Upgrade, which opens Plan and usage (billing is not open: no checkout or payment link).
  const upgrade = page.getByRole("menuitem", { name: /^Upgrade/ });
  const upgradeOpensPlan = async () => {
    await page.getByRole("button", { name: "Account menu", exact: true }).click();
    await expect(page.locator("[data-plan-usage]")).toContainText("Free plan");
    await expect(page.locator("[data-plan-usage]")).toContainText("81 of 100 people");
    await expect(upgrade).toBeEnabled();
    await expect(upgrade).toContainText("Coming soon");
    await expect(page.locator("[data-account-menu] a[href*='checkout'], [data-account-menu] a[href*='billing']")).toHaveCount(0);
    await upgrade.click();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator("[data-plan-current]")).toContainText("Free");
    await expect(panel(page).locator("a[href*='checkout'], a[href*='billing']")).toHaveCount(0);
  };
  await page.keyboard.press("Escape");
  await upgradeOpensPlan();
  await page.keyboard.press("Escape");

  // Phone, 390: full-screen rows; a plan opens its own view and goes back to the list.
  await page.setViewportSize({ width: 390, height: 844 });
  // The row is there for the owner whatever the plan read does; the plan's name joins it once the read answers, so it is found by its id, not its whole name.
  const planRow = settings(page).locator('[data-settings-row="plan"]');
  await page.route(`**${api}/plan`, (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "unavailable" }) }));
  await page.goto(`${base}/crm/people?settings=home`);
  await expect(settings(page)).toBeVisible();
  await expect(planRow).toContainText("Plan and usage");
  await page.unroute(`**${api}/plan`);
  await page.goto(`${base}/crm/people?settings=home`);
  await expect(planRow).toContainText("Free");
  await planRow.click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('[data-plan-meter="contacts"]')).toContainText("81 of 100");
  await panel(page).getByRole("button", { name: "Show all", exact: true }).click();
  await expect(panel(page).locator('[data-plan-meter="communities"]')).toContainText("Full");
  await expect(panel(page).locator("[data-plan-current]")).toContainText("Free");
  await expect(panel(page).locator('[data-plan-meter="contacts"] [role=progressbar]')).toHaveAttribute("aria-valuenow", "81");
  // The wish was kept.
  await panel(page).getByRole("button", { name: /^Starter/ }).click();
  await expect(panel(page).getByRole("button", { name: "We’ll tell you when it opens" })).toBeVisible();
  await audit(page, "plan-phone-390", true, "[data-settings-dialog]");
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await panel(page).locator("[data-plan-current]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/plan-top-${width}.png` });
    await panel(page).locator("[data-plan-extras]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/plan-extras-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // The limit dialog: the real Add person form, with the server's plan-limit refusal stubbed for its create.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/crm/people`);
  // Wait for hydration: the create form is a Radix dialog and the fetch observer that shows "Limit reached" installs with the shell.
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await page.route(`**${api}/contacts`, (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "Your ministry’s plan allows 100 people.", details: { reason: "plan_limit", meter: "contacts", limit: 100 } }) })
    : route.continue());
  await page.getByRole("button", { name: "Add person", exact: true }).first().click();
  await page.getByLabel("Full name").fill("Synthetic Limit Person");
  await page.getByRole("button", { name: "Save person", exact: true }).click();
  await expect(limitDialog(page)).toBeVisible();
  await expect(limitDialog(page)).toContainText("Your ministry’s plan allows 100 people.");
  await expect(limitDialog(page).getByRole("button", { name: "See plans", exact: true })).toBeVisible();
  await expect(page.getByText("Could not save this person. Try again.")).toHaveCount(0);
  await expect(page.locator('input[name="name"]')).toHaveValue("Synthetic Limit Person");
  await audit(page, "plan-limit-desktop-1440", false, "[role=dialog]");
  await limitDialog(page).getByRole("button", { name: "See plans", exact: true }).click();
  await expect(panel(page)).toBeVisible();
  await page.unroute(`**${api}/contacts`);

  // The same dialog on a phone: full width, 44px actions.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(`**${api}/contacts`, (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "Your ministry’s plan allows 100 people.", details: { reason: "plan_limit", meter: "contacts", limit: 100 } }) })
    : route.continue());
  await page.goto(`${base}/crm/people`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  // The unified phone hides the list header's add behind its floating button; press it the way that button does.
  if (unifiedNavOn) await pressHidden(page.locator("[data-list-add]").first()); else await page.getByRole("button", { name: "Add person", exact: true }).first().click();
  await page.getByLabel("Full name").fill("Synthetic Phone Limit");
  await page.getByRole("button", { name: "Save person", exact: true }).click();
  await expect(limitDialog(page)).toBeVisible();
  await audit(page, "plan-limit-phone-390", true, "[role=dialog]");
  await limitDialog(page).getByRole("button", { name: "Not now", exact: true }).click();
  await expect(limitDialog(page)).toHaveCount(0);
  await page.unroute(`**${api}/contacts`);
  await page.setViewportSize({ width: 1440, height: 900 });

  // An admin: no Plan and usage section, the plan read refused, and a limit dialog that asks an owner.
  await expect.poll(async () => (await ben.page.request.get(`${api}/plan`, { headers })).status()).toBe(403);
  expect((await ana.page.request.get(`${api}/plan`, { headers })).status()).toBe(403);
  await ben.page.goto(`${base}/crm/people?settings=plan`);
  await expect(settings(ben.page)).toBeVisible();
  await expect(ben.page.locator("[data-plan-panel]")).toHaveCount(0);
  await expect(settings(ben.page).getByRole("button", { name: "Plan and usage", exact: true })).toHaveCount(0);
  await ben.page.route(`**${api}/contacts`, (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: "Your ministry’s plan allows 100 people.", details: { reason: "plan_limit", meter: "contacts", limit: 100 } }) })
    : route.continue());
  await ben.page.keyboard.press("Escape");
  await ben.page.goto(`${base}/crm/people`);
  await ben.page.getByRole("button", { name: "Add person", exact: true }).first().click();
  await ben.page.getByLabel("Full name").fill("Synthetic Limit Admin");
  await ben.page.getByRole("button", { name: "Save person", exact: true }).click();
  await expect(limitDialog(ben.page)).toContainText("Ask a ministry owner to review the plan.");
  await expect(limitDialog(ben.page).getByRole("button", { name: "See plans", exact: true })).toHaveCount(0);

  expect(errors, "page errors").toEqual([]);
});
