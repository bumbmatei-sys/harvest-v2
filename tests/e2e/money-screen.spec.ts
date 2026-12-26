import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Finance and Project budget (founder mockup docs/design/money/money-reference.html): both views read one ledger, so the totals match exactly; owners record a
// gift and an expense, edit and void an expense and save the plan; a viewer sees plan, spent and remaining only. Light and dark, 1440 and 390, axe, 44px targets.
// Synthetic data only; no payment is taken. Screenshots go to MONEY_SHOTS (default under test-results); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1400 } });
const dir = process.env.MONEY_SHOTS ?? "test-results/money-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("[data-money-screen] button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });
const stat = (page: Page, index: number) => page.locator(`[data-money-stat="${index}"]`);
const figures = (page: Page) => Promise.all([0, 1, 2, 3].map((index) => stat(page, index).innerText()));

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-money-screen]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}

test("money: one ledger in both views; record, edit, void, plan; viewer sees totals only; 1440 and 390, light and dark", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const key = () => ({ "Idempotency-Key": randomUUID() });
  const project = (await (await post(page, `/api/workspaces/${tenant}/campaigns`, { name: "Tanzania outreach", type: "conference" }, key())).json()).id as string;
  await post(page, `/api/workspaces/${tenant}/campaigns`, { name: "Orlando youth nights", type: "local_outreach" }, key());
  const budget = `/api/workspaces/${tenant}/campaigns/${project}/budget`;
  for (const [category, plannedCents] of [["travel_transport", "500000"], ["accommodation", "400000"], ["equipment_production", "100000"]]) expect((await post(page, `${budget}/lines`, { category, plannedCents })).status()).toBe(201);
  for (const [amountCents, giftDate, supporterName, methodLabel] of [["250000", "2026-12-10", "Grace Church", "Bank transfer"], ["80000", "2026-12-14", "", "Cash"]]) {
    expect((await post(page, `/api/workspaces/${tenant}/giving/gifts`, { amountCents, giftDate, supporterName: supporterName || undefined, methodLabel, currency: "USD", campaignId: project, confirmed: true }, key())).ok()).toBe(true);
  }
  expect((await post(page, `${budget}/expenses`, { spentOn: "2026-12-12", amountCents: "125000", category: "travel_transport", description: "Flight deposit" })).status()).toBe(201);
  expect((await post(page, `${budget}/expenses`, { spentOn: "2026-12-16", amountCents: "34000", category: "equipment_production", description: "Sound equipment" })).status()).toBe(201);

  // A link to a project that is not there opens no project at all, never another one.
  await page.goto(`/workspaces/${tenant}/giving/ledger?project=${randomUUID()}`);
  await expect(page.locator("main h1, h1").first()).toBeVisible();
  await expect(page.locator("[data-money-screen]")).toHaveCount(0);

  await page.goto(`/workspaces/${tenant}/giving/ledger?project=${project}`);
  await hydrated(page);
  // The project view is named after its project.
  await expect(page.getByRole("heading", { name: "Tanzania outreach", level: 1 })).toBeVisible();
  // Raised 3,300; expenses 1,590; planned 10,000; remaining 8,410: the same in both views.
  const finance = await figures(page);
  expect(finance).toEqual(["$3,300", "$1,590", "$10,000", "$8,410"]);
  await expect(page.locator("[data-money-list] button")).toHaveCount(4);
  await audit(page, "finance-1440", false);
  await page.setViewportSize({ width: 1280, height: 900 });
  await audit(page, "finance-1280", false);
  // The open tab's focus frame, seen whole.
  await page.getByRole("tab", { name: "Finance" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await page.screenshot({ path: "test-results/money-shots/finance-1280-tab-focus.png", clip: { x: 272, y: 60, width: 500, height: 160 } });
  await page.setViewportSize({ width: 1440, height: 1400 });
  // Wide screens use their width: the totals sit beside the transactions, and the record actions are in the page header.
  const summary = (await page.locator("[data-money-summary]:visible").boundingBox())!, list = (await page.locator("[data-money-list]:visible").boundingBox())!;
  expect(list.x).toBeGreaterThan(summary.x + summary.width);
  expect(list.width).toBeGreaterThan(560);
  // Each row says what it is in text, and expense amounts carry a sign.
  await expect(page.locator("[data-money-list] button", { hasText: "Flight deposit" })).toContainText("Expense");
  await expect(page.locator("[data-money-list] button", { hasText: "Flight deposit" })).toContainText("\u2212$1,250");
  await expect(page.locator("[data-money-list] button", { hasText: "Grace Church" })).toContainText("Gift");
  // The shared Tabs: a tabpanel the tab controls, and the arrow keys move between tabs.
  const financeTab = page.getByRole("tab", { name: "Finance" });
  await expect(financeTab).toHaveAttribute("aria-controls", /.+/);
  await expect(page.getByRole("tabpanel")).toBeVisible();
  await financeTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Project budget" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Project budget", level: 1 })).toBeVisible();
  expect(await figures(page)).toEqual(finance);
  await expect(page.locator("[data-money-screen] b", { hasText: "Travel and transport" })).toBeVisible();
  await audit(page, "budget-1440", false);

  // Record a gift: the live hint, then both views change together.
  await page.getByRole("button", { name: "Record gift" }).click();
  const sheet = page.locator("[data-money-sheet]");
  await sheet.getByLabel(/^Amount/).fill("100");
  await expect(sheet.locator("[data-money-hint]")).toHaveText("Funds raised after gift · $3,400");
  await sheet.getByLabel("Donor name (optional)").fill("Hope Fellowship");
  // A tablet turned over crosses 1024px: the open form keeps its shape, so what was typed stays.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 834, height: 1194 });
  await expect(sheet.getByLabel("Donor name (optional)")).toHaveValue("Hope Fellowship");
  await expect(sheet.getByLabel(/^Amount/)).toHaveValue("100");
  await page.setViewportSize(size);
  await sheet.getByRole("button", { name: "Record gift" }).click();
  await expect(page.getByText("✓ $100 gift recorded in both views.")).toBeVisible();
  await expect(stat(page, 0)).toHaveText("$3,400");
  await page.getByRole("button", { name: "View in Finance →" }).click();
  await expect(stat(page, 0)).toHaveText("$3,400");

  // Record an expense over the Travel plan: remaining hint, over-budget line in the budget view.
  await page.getByRole("button", { name: "Record expense" }).click();
  await sheet.getByLabel(/^Amount/).fill("4000");
  await sheet.getByLabel("Expense description").fill("Bus rental");
  await sheet.getByLabel("Budget category").selectOption("travel_transport");
  await expect(sheet.locator("[data-money-hint]")).toHaveText("Budget remaining after expense · $4,410");
  await sheet.getByRole("button", { name: "Record expense" }).click();
  await expect(page.getByText("✓ $4,000 expense recorded in both views.")).toBeVisible();
  await expect(stat(page, 1)).toHaveText("$5,590");
  await page.getByRole("tab", { name: "Project budget" }).click();
  await expect(page.getByText("Over by $250")).toBeVisible();

  // Edit the plan; transactions stay.
  await page.getByRole("button", { name: "Edit plan" }).click();
  await sheet.getByLabel(/^Travel and transport/).fill("6000");
  await sheet.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget updated. Transactions unchanged.")).toBeVisible();
  await expect(stat(page, 2)).toHaveText("$11,000");
  await expect(page.getByText("Over by")).toHaveCount(0);

  // Focus: a sheet takes focus; closing returns it to the row that opened it.
  const flight = page.locator("[data-money-list] button", { hasText: "Flight deposit" });
  await flight.click();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest("[data-money-sheet]"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(flight).toBeFocused();

  // Void the bus rental: gone from both views, listed under the voided expenses.
  await page.locator("[data-money-list] button", { hasText: "Bus rental" }).click();
  await sheet.getByRole("button", { name: "Void expense" }).click();
  await sheet.getByRole("button", { name: "Confirm void" }).click();
  await expect(page.getByText("Expense voided in both views.")).toBeVisible();
  // The voided row is gone, so focus goes to the Transactions heading.
  await expect(page.getByRole("heading", { name: "Transactions" })).toBeFocused();
  await expect(stat(page, 1)).toHaveText("$1,590");
  await page.getByRole("button", { name: /How totals work/ }).click();
  await sheet.getByRole("button", { name: "View voided expenses" }).click();
  await expect(sheet.getByText("Bus rental")).toBeVisible();
  await page.keyboard.press("Escape");

  // A viewer sees plan, spent and remaining; no raised figure, no transactions, no Record buttons.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1400 } });
  try {
    const other = await context.newPage();
    const viewerMail = await signIn(other);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email: viewerMail, role: "viewer" } })).status()).toBe(200);
    await other.goto(`/workspaces/${tenant}/giving/ledger?tab=budget&project=${project}`);
    await expect(other.getByRole("heading", { name: "Project budget", level: 1 })).toBeVisible();
    await expect(stat(other, 0)).toHaveText("—");
    await expect(stat(other, 2)).toHaveText("$11,000");
    await expect(other.getByRole("button", { name: "Record gift" })).toHaveCount(0);
    await expect(other.locator("[data-money-list]")).toHaveCount(0);
  } finally { await context.close(); }

  // The Project budget page's Record links open the matching sheet; `campaign=` is an alias of `project=`.
  await page.goto(`/workspaces/${tenant}/giving/ledger?tab=budget&campaign=${project}&record=gift`);
  await expect(page.getByRole("dialog", { name: "Record a gift" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(`/workspaces/${tenant}/giving/ledger?tab=budget&project=${project}&record=expense`);
  await expect(page.getByRole("dialog", { name: "Record an expense" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Phone (390): bottom sheets, 44px targets, light and dark.
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  try {
    const cookies = await page.context().cookies();
    await phoneContext.addCookies(cookies);
    const phone = await phoneContext.newPage();
    await phone.goto(`/workspaces/${tenant}/giving/ledger?project=${project}`);
    await hydrated(phone);
    // Phone layout: header, then the shell's section tabs (Finance and Project budget are its page menu), then the project; no tab row of our own and no floating pill.
    await expect(phone.getByRole("tablist")).toBeHidden();
    await expect(phone.locator("[data-money-footer]")).toBeHidden();
    await expect(phone.locator("[data-money-screen] header")).toBeHidden();
    await audit(phone, "finance-390", true);
    // Gift and expense details: a full screen with the curved header band and the round back button.
    await phone.locator("[data-money-list] button", { hasText: "Flight deposit" }).click();
    const detail = phone.locator("[data-money-sheet]");
    await expect(detail.locator(".phone-header-curve")).toBeVisible();
    // The sheet is portalled outside the screen and still has the money colours.
    await expect(detail).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    // In dark too the header band stands apart from the page under it.
    await phone.evaluate(() => { document.documentElement.dataset.theme = "dark"; document.documentElement.classList.add("dark"); });
    const [band, under] = await detail.evaluate((sheet) => [getComputedStyle(sheet.querySelector(".phone-header-curve")!).backgroundColor, getComputedStyle(sheet).backgroundColor]);
    expect(band).not.toBe(under);
    console.log("detail header band", band, "page", under);
    await phone.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
    await audit(phone, "detail-390", true);
    await detail.getByTestId("phone-detail-back").click();
    await expect(detail).toBeHidden();
    await phone.goto(`/workspaces/${tenant}/giving/ledger/budget?project=${project}`);
    await hydrated(phone);
    await audit(phone, "budget-390", true);
    // No floating + on the phone; the + in the top row opens a small sheet: Record gift first, Record expense second; the ••• sheet lists them first too.
    await phone.getByRole("button", { name: "Record", exact: true }).click();
    const choose = phone.getByRole("dialog", { name: "Record" });
    await expect(choose.getByRole("button", { name: /^Record / })).toHaveText([/Record gift/, /Record expense/]);
    await choose.getByRole("button", { name: "Record gift" }).click();
    await expect(phone.getByRole("dialog", { name: "Record a gift" })).toBeVisible();
    await audit(phone, "gift-sheet-390", true);
  } finally { await phoneContext.close(); }
  expect(errors).toEqual([]);
});

test("money: a ministry without projects offers New project only to someone who can create one", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Empty Budget Church", audience: "church" } })).json()).tenantId as string;
  const url = `/workspaces/${tenant}/giving/ledger?tab=budget`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.getByRole("link", { name: "New project" })).toBeVisible();
  await page.screenshot({ path: "test-results/money-shots/budget-new-project-390.png" });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const viewer = await context.newPage();
    const email = await signIn(viewer);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "viewer" } })).status()).toBe(200);
    await viewer.goto(url);
    await expect(viewer.locator("[data-money-screen]")).toBeVisible();
    await expect(viewer.locator("[data-money-screen]")).toContainText("Create a project to track its money.");
    await expect(viewer.getByRole("link", { name: "New project" })).toHaveCount(0);
  } finally { await context.close(); }
});
