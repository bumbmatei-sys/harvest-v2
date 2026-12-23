import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { expectFullWidthShell } from "./helpers/layout";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { tabItem, unifiedNavOn } from "./helpers/unified-nav";

// Giving > Income and expenses (ministry administration screens, founder approval 5 Dec 2026): the ledger at 1280 and 390, light and dark, with axe,
// sideways-scroll and 44px checks, the phone header order, add, edit and void of an expense, the totals and charts of one currency at a time
// (chart26 overview, expenses by category, the phone stat-card12 pair), the empty state, CSV export and the neutral refusal for a plain member. Synthetic data only. Screenshots go to LEDGER_SHOTS (default under test-results); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const dir = process.env.LEDGER_SHOTS ?? "test-results/ledger-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) {
      expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
      expect.soft(await phoneListOrderProblems(page), `${name} ${mode} header order`).toEqual([]);
    }
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}

async function setup(page: Page) {
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const campaign = await post(page, `/api/workspaces/${tenant}/campaigns`, { name: "Winter outreach", type: "conference" }, { "Idempotency-Key": randomUUID() });
  expect(campaign.status()).toBe(201);
  const campaignId = (await campaign.json()).id as string;
  const usd = await (await post(page, `/api/workspaces/${tenant}/fundraising`, { title: "Christmas meals", goalCents: "500000", currency: "USD", campaignId }, { "idempotency-key": randomUUID() })).json();
  const eur = await (await post(page, `/api/workspaces/${tenant}/fundraising`, { title: "Mission trip", goalCents: "200000", currency: "EUR" }, { "idempotency-key": randomUUID() })).json();
  for (const [fund, amountCents, giftDate] of [[usd.id, "25000", "2026-11-20"], [usd.id, "15000", "2026-11-21"], [eur.id, "9000", "2026-11-21"]] as const) {
    expect((await post(page, `/api/workspaces/${tenant}/fundraising/${fund}/gifts`, { amountCents, giftDate, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  }
  const api = `/api/workspaces/${tenant}/giving/ledger`;
  for (const expense of [{ amountCents: "80000", currency: "USD", date: "2026-11-22", category: "Rent", note: "Hall for December" }, { amountCents: "4550", currency: "USD", date: "2026-11-21", category: "Supplies", campaignId }]) {
    expect((await post(page, `${api}/expenses`, expense, { "Idempotency-Key": randomUUID() })).ok()).toBe(true);
  }
  return { tenant, api, url: `/workspaces/${tenant}/giving/ledger?view=all` };
}

test("ledger: desktop and phone, light and dark; add, edit and void an expense; totals per currency; export; members are refused", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { tenant, api, url } = await setup(page);

  // Desktop (1280): the CRM list header, the totals per currency (never mixed), the table with signed amounts.
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Finance", level: 1 })).toBeVisible();
  await hydrated(page);
  // The charts open on the currency with the most money moved (USD); figures are never added across currencies.
  await expect(page.locator("[data-ledger-currency]")).toHaveCount(1);
  await expect(page.locator("[data-ledger-currency]")).toHaveAttribute("data-ledger-currency", "USD");
  const usd = page.locator("[data-ledger-figures]");
  await expect(usd).toContainText("$400.00");
  await expect(usd).toContainText("$845.50");
  await expect(usd).toContainText("-$445.50");
  await expect(page.getByTestId("report-chart-ledger-months").locator("svg .recharts-area")).toHaveCount(2);
  await expect(page.getByTestId("report-chart-ledger-months").locator(".recharts-legend-wrapper")).toContainText("Expenses");
  await expect(page.getByTestId("report-table-ledger-months")).toContainText("November 2026");
  const bars = page.getByTestId("report-table-ledger-categories");
  await expect(bars.getByRole("row")).toHaveCount(3);
  await expect(bars.getByRole("row").filter({ hasText: "Rent" })).toContainText("$800");
  await expect(page.getByTestId("report-chart-ledger-categories").locator(".recharts-bar-rectangle")).toHaveCount(2);
  // The currency select shows the other currency's figures alone.
  await page.locator("[data-ledger-chart-currency]").click();
  await page.getByRole("option", { name: "EUR" }).click();
  await expect(usd).toContainText("€90.00");
  await expect(usd).not.toContainText("$");
  await expect(page.locator("[data-ledger-no-expenses]")).toBeVisible();
  await page.locator("[data-ledger-chart-currency]").click();
  await page.getByRole("option", { name: "USD" }).click();
  await expect(usd).toContainText("$845.50");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const table = page.getByRole("table", { name: "Income and expenses", exact: true });
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table.getByRole("row").filter({ hasText: "Supplies" })).toContainText("Winter outreach");
  await expect(table.getByRole("row").filter({ hasText: "Rent" })).toContainText("-$800.00");
  await expectFullWidthShell(page);
  // With the unified menu the ledger is a tab of Manage's Finance section.
  await expect(unifiedNavOn ? await tabItem(page, "Finance") : page.locator("[data-sidebar=sidebar]").first().getByRole("link", { name: "Finance" })).toBeVisible();
  await audit(page, "ledger-1280", false);

  // Add an expense through the form (form-layout8 dialog).
  await page.getByRole("button", { name: "Add expense" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await dialog.getByLabel("Amount").fill("120.25");
  await dialog.getByLabel("Category").fill("Travel");
  await dialog.getByLabel(/^Note/).fill("Fuel for the van");
  await page.screenshot({ path: `${dir}/ledger-1280-add-light.png` });
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();
  await expect(table.getByRole("row").filter({ hasText: "Travel" })).toContainText("-$120.25");
  await expect(page.locator("h1 [data-slot=badge]")).toHaveText("6");

  // Edit it, then void it: it stays, struck through, and leaves the totals.
  await table.getByRole("button", { name: "Actions for Travel" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await expect(edit.getByLabel("Amount")).toHaveValue("120.25");
  await edit.getByLabel("Amount").fill("130");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(table.getByRole("row").filter({ hasText: "Travel" })).toContainText("-$130.00");
  await table.getByRole("button", { name: "Actions for Travel" }).click();
  await page.getByRole("menuitem", { name: "Void" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Void" }).click();
  await expect(table.getByRole("row").filter({ hasText: "Travel" })).toContainText("Voided");
  await expect(usd).toContainText("$845.50");

  // The entry detail (side sheet) for a gift has no actions.
  await table.getByRole("button", { name: "Gift" }).first().click();
  const sheet = page.locator("[data-ledger-entry]");
  await expect(sheet.locator("[data-ledger-entry-amount]")).toContainText(/^\+/);
  await expect(sheet.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await page.screenshot({ path: `${dir}/ledger-1280-detail-light.png` });
  await page.keyboard.press("Escape");

  // Expenses tab and the server-side category filter; the export follows the filters.
  await page.getByRole("tab", { name: "Expenses" }).click();
  await expect(table.getByRole("row")).toHaveCount(4);
  await page.getByRole("button", { name: "Filters" }).first().click();
  await page.getByLabel("Category").selectOption("Rent");
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Remove filter Rent" })).toBeVisible();
  // The charts follow the filters: only Rent in the categories, no income in the figures.
  await expect(bars.getByRole("row")).toHaveCount(2);
  await expect(bars).toContainText("Rent");
  await expect(usd).toContainText("$800.00");
  await expect(usd.locator("div").first()).toContainText("$0.00");
  await page.locator("[data-ledger-more]").click();
  const href = await page.locator("[data-ledger-export]").getAttribute("href");
  await page.keyboard.press("Escape");
  expect(href).toContain("type=expense");
  expect(href).toContain("category=Rent");
  const csv = await page.request.get(href!);
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  const [header, row] = text.replace(/^\uFEFF/, "").trim().split("\n").map((line) => line.trim());
  expect(header).toBe("Date,Type,Entry,Category,Project,Fundraiser,Amount,Currency,Note,Voided");
  expect(text.trim().split("\n")).toHaveLength(2);
  // The amount is a plain decimal with its currency beside it, and the entry is not voided (the last column is empty).
  expect(row).toContain(",Expense,");
  expect(row).toContain(",Rent,");
  expect(row).toMatch(/,800\.00,USD,[^,]*,$/);
  await page.getByRole("button", { name: "Remove filter Rent" }).click();
  await page.getByRole("tab", { name: "All" }).click();
  await expect(table.getByRole("row")).toHaveCount(7);

  // Phone (390): search with More and add, the type pills with the filter button, the count, then the totals, then the rows by day.
  const phone = await phoneContext(browser, page);
  await phone.goto(url);
  await expect(phone.locator("[data-ledger-phone-rows]")).toBeVisible();
  await expect(phone.locator("[data-phone-count]")).toHaveText("6 entries");
  // The h1 stays for screen readers only (visually hidden, 1px clip).
  expect((await phone.getByRole("heading", { name: "Finance", level: 1 }).boundingBox())!.width).toBeLessThanOrEqual(1);
  const order = await phone.evaluate(() => {
    const top = (selector: string) => [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length)!.getBoundingClientRect();
    return { count: top("[data-phone-count]").bottom, totals: top("[data-ledger-totals]").top, totalsBottom: top("[data-ledger-totals]").bottom, rows: top("[data-ledger-phone-rows]").top };
  });
  // With the unified menu the count line is for screen readers only (R4), so only the earlier phone keeps the count-above-totals order.
  if (!unifiedNavOn) expect(order.count).toBeLessThanOrEqual(order.totals);
  expect(order.totalsBottom).toBeLessThanOrEqual(order.rows);
  // Phone: Income and Expenses side by side with their trend lines; no big chart.
  if (unifiedNavOn) {
    // R4 (navigation reference): one balance panel with income and expenses, no trend lines; the balance keeps its cents, income and expenses are whole amounts.
    await expect(phone.locator("[data-ledger-balance]")).toContainText("Available balance · USD");
    await expect(phone.locator("[data-ledger-balance]")).toContainText("$400");
    await expect(phone.locator("[data-ledger-balance]")).toContainText("$846");
    await expect(phone.locator("[data-ledger-phone-stats] [data-testid=stat-card]")).toHaveCount(0);
    await expect(phone.getByRole("heading", { name: "Transactions", level: 2 })).toBeVisible();
  } else {
    await expect(phone.locator("[data-ledger-phone-stats] [data-testid=stat-card]")).toHaveCount(2);
    await expect(phone.locator("[data-ledger-phone-stats] [data-sparkline] svg")).toHaveCount(2);
    await expect(phone.locator("[data-ledger-phone-stats]")).toContainText("$400");
    await expect(phone.locator("[data-ledger-phone-stats]")).toContainText("$846");
    await expect(phone.locator("[data-ledger-phone-stats]")).not.toContainText(".00");
  }
  await expect(phone.locator("[data-ledger-charts]")).toBeHidden();
  await audit(phone, "ledger-390", true);
  // The phone's currency choice sits in the More menu.
  await phone.getByRole("button", { name: "More actions" }).click();
  await phone.getByRole(unifiedNavOn ? "button" : "menuitemradio", { name: "EUR" }).click();
  await expect(phone.locator("[data-ledger-phone-stats]")).toContainText("€90");
  await phone.getByRole("navigation", { name: "Entry type" }).getByRole("button", { name: "Expenses" }).click();
  await expect(phone.locator("[data-phone-count]")).toHaveText("3 entries");
  // With the unified menu the filter is a row of the ••• sheet (no filter button beside the search).
  if (unifiedNavOn) { await phone.getByRole("button", { name: "More actions" }).click(); await phone.getByRole("button", { name: "Filters", exact: true }).click(); }
  else await phone.locator("[data-ledger-filters]").first().click();
  await expect(phone.locator("[data-ledger-filter-sheet]")).toBeVisible();
  await phone.screenshot({ path: `${dir}/ledger-390-filters-light.png` });
  await phone.keyboard.press("Escape");
  await phone.locator("[data-ledger-row]").filter({ hasText: "Rent" }).click();
  await expect(phone.getByTestId("phone-detail-header")).toBeVisible();
  await expect(phone.getByRole("button", { name: "Entry actions" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(phone, mode); await phone.screenshot({ path: `${dir}/ledger-390-detail-${mode}.png` }); }
  await scheme(phone, "light");
  await phone.getByTestId("phone-detail-back").click();
  if (unifiedNavOn) {
    // Finance on the unified phone always opens the reference's screen, also with a project; the project ledger is one step away in •••.
    await phone.goto(`/workspaces/${tenant}/giving/ledger`);
    await expect(phone.locator("[data-ledger-balance]")).toBeVisible();
    await expect(phone.locator("[data-money-screen]")).toHaveCount(0);
    await phone.getByRole("button", { name: "More actions" }).click();
    // Record gift sits with Add expense at the top, before the export.
    expect((await phone.getByRole("dialog").locator("a, button:not([data-slot=sheet-close])").allInnerTexts()).map((text) => text.trim()).filter(Boolean).slice(0, 2)).toEqual(["Add expense", "Record gift"]);
    await phone.getByRole("link", { name: "Record gift" }).click();
    await expect(phone.getByRole("dialog", { name: "Record a gift" })).toBeVisible();
    await phone.goto(`/workspaces/${tenant}/giving/ledger`);
    await phone.getByRole("button", { name: "More actions" }).click();
    await phone.getByRole("link", { name: "By project" }).click();
    await expect(phone.locator("[data-money-screen]")).toBeVisible();
    // The phone + menu's Expense opens the Add expense form on that screen.
    await phone.goto(`/workspaces/${tenant}/giving/ledger?create=expense`);
    await expect(phone.getByRole("dialog", { name: "Add expense" })).toBeVisible();
    // Add expense on the phone is the same drawer as from +; what it saves shows in the list at once.
    await expect(phone.locator('[data-quick-create="expense"]')).toBeVisible();
    await phone.getByRole("dialog").getByLabel("Amount").fill("12.50");
    await phone.getByRole("dialog").getByLabel("Category").fill("Synthetic candles");
    await phone.getByRole("dialog").getByRole("button", { name: "Add expense" }).click();
    await expect(phone.locator('[data-quick-create="expense"]')).toHaveCount(0);
    await expect(phone.locator("[data-ledger-phone]")).toContainText("Synthetic candles");
  } else {
    // With the earlier phone menu the project ledger opens its expense form itself: Create's row is "Expense".
    await phone.goto(`/workspaces/${tenant}/giving/ledger?create=expense`);
    await expect(phone.getByRole("dialog", { name: "Record an expense" })).toBeVisible();
  }
  await phone.screenshot({ path: `${dir}/ledger-390-add-light.png` });
  await phone.context().close();

  // A plain member: no menu entry, the neutral access state and a refused API.
  const member = await asMember(browser, page, tenant);
  await member.goto(url);
  await expect(member.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  await expect(member.locator("[data-ledger-currency]")).toHaveCount(0);
  await expect(member.getByRole("link", { name: "Income and expenses" })).toHaveCount(0);
  expect((await member.request.get(api)).status()).toBe(403);
  await member.screenshot({ path: `${dir}/ledger-1280-member-light.png` });
  await member.context().close();
  expect(errors).toEqual([]);
});

test("finance on a wide screen: income and no project still shows the balance and transactions first", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu keeps the project screen");
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Hope Chapel", audience: "church" })).json()).tenantId as string;
  const fund = await (await post(page, `/api/workspaces/${tenant}/fundraising`, { title: "General giving", goalCents: "500000", currency: "EUR" }, { "idempotency-key": randomUUID() })).json();
  expect((await post(page, `/api/workspaces/${tenant}/fundraising/${fund.id}/gifts`, { amountCents: "257500", giftDate: "2026-11-21", confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  await expect(page.locator("[data-ledger-totals]")).toContainText("€2,575");
  await expect(page.getByRole("table", { name: "Transactions" }).or(page.locator("[data-slot=table-container]")).first()).toContainText("€2,575");
  await expect(page.locator("[data-money-screen]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Record gift" })).toHaveAttribute("href", `/workspaces/${tenant}/giving/gifts?create=gift`);
  await expect(page.locator("main [data-phone-more]")).toBeHidden();
  // No project yet: nothing to view by project.
  // Two buttons in the header; the rest sits under •••.
  await page.locator("[data-ledger-more]").click();
  await expect(page.locator("[data-ledger-projects]")).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "New project" })).toHaveAttribute("href", `/workspaces/${tenant}/campaigns/new`);
  await page.keyboard.press("Escape");
  await audit(page, "finance-no-project-1440", false);
  // A budget category reads by its name, never its code: the table, the chart, and the phone's rows.
  expect((await post(page, `/api/workspaces/${tenant}/giving/ledger/expenses`, { amountCents: "4000", currency: "EUR", date: "2026-11-22", category: "travel_transport" }, { "Idempotency-Key": randomUUID() })).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole("table", { name: "Income and expenses", exact: true })).toContainText("Travel and transport");
  await expect(page.locator("#main-content")).not.toContainText("travel_transport");
  // At 1024 the four figures are two by two and the category card is under the overview, whole.
  await page.setViewportSize({ width: 1024, height: 900 });
  const figures = page.locator("[data-ledger-figures] > div");
  await expect.poll(async () => (await figures.evaluateAll((nodes) => new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top))).size))).toBe(2);
  const [overview, categories] = await page.locator("[data-ledger-charts] > div").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON() as DOMRect));
  expect(categories.top).toBeGreaterThanOrEqual(overview.bottom);
  await audit(page, "finance-1024", false);
  // At 1200 and 1280 a long name and a five-figure amount are read whole: nothing sticks out of the categories card.
  expect((await post(page, `/api/workspaces/${tenant}/giving/ledger/expenses`, { amountCents: "1234567", currency: "EUR", date: "2026-11-22", category: "Conference accommodation and volunteer equipment" }, { "Idempotency-Key": randomUUID() })).ok()).toBe(true);
  for (const width of [1200, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    const card = page.getByTestId("report-card-ledger-categories");
    await expect(card).toContainText("€12,345.67");
    await expect.poll(() => card.evaluate((node) => { const box = node.getBoundingClientRect();
      return [...node.querySelectorAll("th, td, svg text")].filter((part) => { const own = part.getBoundingClientRect(), edge = part.closest("svg")?.getBoundingClientRect() ?? box;
        return own.width > 0 && (own.left < edge.left - 0.5 || own.right > edge.right + 0.5); }).length; })).toBe(0);
    await audit(page, `finance-long-category-${width}`, false);
  }
  // The export and the search use the readable name too.
  const ledger = `/api/workspaces/${tenant}/giving/ledger`;
  expect(await (await page.request.get(`${ledger}/export`)).text()).toContain("Travel and transport");
  expect((await (await page.request.get(`${ledger}?q=travel%20and`)).json()).count).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-ledger-phone]")).toContainText("Travel and transport");
  await expect(page.locator("#main-content")).not.toContainText("travel_transport");
  await page.setViewportSize({ width: 1440, height: 900 });
  // The other giving pages use the width too, with no card around the page.
  await page.goto(`/workspaces/${tenant}/giving/fundraising`);
  await expect(page.locator("[data-fundraising-desktop]")).toHaveCSS("border-top-width", "0px");
  await audit(page, "fundraising-1440", false);
  await page.goto(`/workspaces/${tenant}/giving/recurring`);
  await audit(page, "recurring-1440", false);
  await page.goto(`/workspaces/${tenant}/giving/ways-to-give`);
  await expect.poll(async () => (await page.locator("[data-ways-to-give-manager] [data-slot=card]").first().boundingBox())?.width ?? 0).toBeGreaterThan(900);
  await audit(page, "ways-to-give-1440", false);
  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  expect((await post(page, `/api/workspaces/${tenant}/campaigns`, { name: "Winter outreach", type: "conference" }, { "Idempotency-Key": randomUUID() })).status()).toBe(201);
  await page.reload();
  await page.locator("[data-ledger-more]").click();
  await page.locator("[data-ledger-projects]").click();
  await expect(page.locator("[data-money-screen]")).toBeVisible();
});

test("finance on a wide screen: an empty ministry shows its ledger, not a project prompt", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu keeps the project screen");
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Hope Chapel", audience: "church" })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  await expect(page.getByText("No entries yet").locator("visible=true")).toBeVisible();
  await expect(page.locator("[data-money-screen]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Record gift" })).toBeVisible();
  await page.locator("[data-ledger-more]").click();
  await expect(page.getByRole("menuitem", { name: "New project" })).toBeVisible();
  await page.keyboard.press("Escape");
  await audit(page, "finance-empty-1280", false);
});

test("ledger: no entries shows the shared empty state and no charts", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Hope Chapel", audience: "church" })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/giving/ledger?view=all`);
  await expect(page.getByRole("heading", { name: "Finance", level: 1 })).toBeVisible();
  await expect(page.getByText("No entries yet").locator("visible=true")).toBeVisible();
  await expect(page.locator("[data-ledger-charts], [data-ledger-phone-stats], [data-ledger-totals]")).toHaveCount(0);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => v.id), `empty ${mode} axe`).toEqual([]);
  }
  await scheme(page, "light");
  await page.screenshot({ path: `${dir}/ledger-1280-empty-light.png`, fullPage: true });
});

async function phoneContext(browser: Browser, owner: Page) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}
async function asMember(browser: Browser, owner: Page, tenant: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
  return page;
}
