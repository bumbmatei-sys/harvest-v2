import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Bundle 1 (4 Dec 2026): the desktop Home dashboard (dashboards-block9, kpi-card1, chart9, chart26) and the campaign page charts (dashboards-block5,
// chart7, kpi-card4), approved on the Studio Admin audit list (1 Dec 2026). Synthetic data and the local test database only. Screenshots go to
// DASH_SHOTS (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.DASH_SHOTS ?? "audit-shots";
const desktop = { width: 1440, height: 900 }, phone = { width: 390, height: 844 };

const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) =>
  page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** Light and dark: no sideways scroll, no axe violation, and a screenshot of each. */
async function check(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} overflow`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
    // The page scrolls inside the shell's main area, so a tall viewport shows the whole dashboard in one image.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.width, height: 2400 });
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/${name}-${mode}-tall.png` });
    await page.setViewportSize(size);
  }
}
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
// The 15th of last month (UTC, the dashboard's month math). A fixed 20 days back lands in the current month from the 21st on, so "This month" would include it.
const lastMonthDay = () => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)).toISOString().slice(0, 10); };
const utcMonth = () => new Date().toISOString().slice(0, 7);

test("desktop Home dashboard and campaign charts: real figures, empty states, permissions-shaped blocks, light and dark with axe", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize(desktop);
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Synthetic Grace Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;

  // A new ministry: the dashboard shows its empty states, never invented numbers.
  await page.goto(`${root}/home`);
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  // With the unified Home the counts on top stand for tasks and events, and contacts is a figure in its chart; the earlier Home keeps its KPI row and task card.
  if (unifiedNavOn) await expect(main.locator("[data-home-kpis], [data-home-list=\"tasks\"]")).toHaveCount(0);
  else await expect(main.locator('[data-home-kpi="contacts"]')).toContainText("0");
  await expect(main.getByTestId("report-card-home-people")).toContainText("No people yet");
  if (!unifiedNavOn) await expect(main.locator('[data-home-list="tasks"]')).toContainText("No open tasks");

  // The month the gifts are dated in. The server reads "this month" when the page loads (the ministry's zone, UTC by default).
  const seededMonth = utcMonth();
  const fund = await (await post(page, `${api}/fundraising`, { title: "Synthetic general fund", goalCents: "100000", currency: "EUR" }, { "idempotency-key": randomUUID() })).json();
  for (const [n, amount, date] of [[1, "10000", day()], [2, "15000", lastMonthDay()], [3, "25000", lastMonthDay()], [4, null, null], [5, null, null]] as const) {
    const person = await (await post(page, `${api}/contacts`, { name: `Synthetic Supporter ${n}`, email: `dash-${n}-${randomUUID().slice(0, 6)}@example.invalid` })).json();
    if (amount) expect((await post(page, `${api}/fundraising/${fund.id}/gifts`, { amountCents: amount, giftDate: date, contactId: person.id, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  }
  const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0].id;
  expect((await post(page, `${api}/crm/tasks`, { title: "Call the new family", assigneeUserId: me, dueAt: new Date(Date.now() - 26 * 3_600_000).toISOString() })).status()).toBe(201);
  expect((await post(page, `${api}/crm/tasks`, { title: "Plan the welcome lunch", assigneeUserId: me, dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString() })).status()).toBe(201);
  // A colleague gives a task for next week: it is not in today's work, so it stands under Needs attention (what My work lists is not repeated there).
  const other = await browser.newContext(), colleague = await other.newPage(), email = await signIn(colleague, `dash-colleague-${randomUUID()}@example.test`);
  expect((await page.request.put(`${api}/members`, { headers: { origin }, data: { email, role: "admin" } })).status()).toBe(200);
  expect((await post(colleague, `${api}/crm/tasks`, { title: "Order the welcome gifts", assigneeUserId: me, dueAt: new Date(Date.now() + 8 * 86_400_000).toISOString() })).status()).toBe(201);
  await other.close();

  const campaign = await (await post(page, `${api}/campaigns`, { name: "Synthetic Spring Outreach", type: "local_outreach" }, { "Idempotency-Key": randomUUID() })).json();
  const capi = `${api}/campaigns/${campaign.id}`;
  for (let n = 0; n < 11; n++) {
    const response = await post(page, `${capi}/boards/tasks`, { board: "general", title: `Synthetic outreach task ${n + 1}`, status: n < 5 ? "done" : "todo",
      ...(n === 10 ? { assigneeId: me, dueDate: day() } : {}) });
    expect(response.status(), await response.text()).toBe(201);
  }
  expect((await post(page, `${capi}/budget/lines`, { category: "venue", plannedCents: "500000" })).status()).toBe(201);
  expect((await post(page, `${capi}/budget/expenses`, { spentOn: day(), amountCents: "125000", category: "venue", description: "Synthetic hall deposit" })).status()).toBe(201);

  // Desktop Home: the KPI row, charts and lists from the server, in the kit dashboard grid.
  // A run that crosses a UTC month boundary after seeding reads today's gift as last month's and the older two as outside both months.
  const crossedMonth = utcMonth() !== seededMonth;
  await page.reload();
  if (unifiedNavOn) {
    await expect(main.locator("[data-home-people-stats]")).toContainText("People5");
    await expect(main.locator("[data-home-people-stats]")).toContainText("New+5");
    await expect(main.locator("[data-home-kpis], [data-home-list=\"tasks\"]")).toHaveCount(0);
    await expect(main.locator('[data-home-quick-card="tasks"]')).toBeVisible();
    await expect(main.locator("[data-home-work-row]").filter({ hasText: "Call the new family" })).toContainText("Overdue");
  } else {
    await expect(main.locator("[data-home-kpis]")).toBeVisible();
    await expect(main.locator('[data-home-kpi="contacts"]')).toContainText("5");
    await expect(main.locator('[data-home-kpi="contacts"]')).toContainText("+5 in 12 weeks");
    await expect(main.locator('[data-home-kpi="giving"]')).toContainText("€500");
    await expect(main.locator('[data-home-kpi="tasks"]')).toContainText("3");
    await expect(main.locator('[data-home-kpi="tasks"]')).toContainText("1 overdue");
    await expect(main.locator('[data-home-list="tasks"] li')).toHaveText([/Call the new family.*Overdue/, /Synthetic outreach task 11.*Project task.*Due today/, /Plan the welcome lunch.*Due/]);
    await expect(main.locator('[data-home-list="tasks"] li').nth(1).getByRole("link")).toHaveAttribute("href", `${root}/campaigns/${campaign.id}`);
  }
  const giving = main.locator("[data-home-giving-stats]");
  await expect(giving).toContainText("€500");
  await expect(giving).toContainText("Gifts3");
  await expect(giving).toContainText(crossedMonth ? "This month€0" : "This month€100");
  await expect(giving).toContainText(crossedMonth ? "Last month€100" : "Last month€400");
  // The weekly table carries every figure; the range toggle shows the last 4 or 12 weeks.
  const people = main.getByTestId("report-card-home-people");
  await expect(people.getByTestId("report-table-home-people").locator("tbody tr")).toHaveCount(12);
  // The card and its buttons arrive as server HTML before the lazily loaded chart part is interactive, and a click in that gap is dropped.
  // The chart draws only in the browser, so a drawn chart means the toggle works.
  await expect(people.locator(".recharts-surface").first()).toBeVisible();
  await people.getByRole("radio", { name: "Last 4 weeks" }).click();
  await expect(people.getByTestId("report-table-home-people").locator("tbody tr")).toHaveCount(4);
  await expect(people.getByTestId("report-table-home-people").locator("tbody tr").last()).toContainText("5");
  // The phone-only blocks are not on the desktop page.
  await expect(main.locator("[data-home-figures]")).toBeHidden();
  await expect(main.locator("[data-home-focus]")).toBeHidden();
  // Two columns from 1280: the right one starts level with the first chart and its cards follow each other with one gap, whatever their heights.
  if (unifiedNavOn) {
    await expect(main.locator('[data-home-block="notifications"]')).toContainText("Order the welcome gifts");
    await expect(main.locator('[data-home-block="notifications"]')).not.toContainText("Call the new family");
    const box = async (id: string) => (await main.locator(`[data-home-block="${id}"]`).boundingBox())!;
    const people = await box("people"), events = await box("events"), attention = await box("notifications"), giving = await box("giving");
    expect(Math.abs(people.y - events.y), "the columns start together").toBeLessThanOrEqual(1);
    expect(Math.abs(attention.y - (events.y + events.height) - 16), "no hole between the two right cards").toBeLessThanOrEqual(1);
    expect(Math.abs(giving.y - (people.y + people.height) - 16), "no hole between the two charts").toBeLessThanOrEqual(1);
  }
  await check(page, "home-1440");

  // Phone: the prototype's Home stays as it was; the desktop blocks are not shown.
  await page.setViewportSize(phone);
  await page.reload();
  // The unified phone Home is the new body without charts (UI rework R2); the earlier phone Home keeps its figures.
  if (unifiedNavOn) await expect(main.locator("[data-ministry-home-body]")).toBeVisible();
  else await expect(main.locator("[data-home-figures]")).toBeVisible();
  await expect(main.locator("[data-home-kpis]")).toBeHidden();
  await expect(main.getByTestId("report-card-home-people")).toBeHidden();
  await main.evaluate((el) => el.scrollTo(0, 0));
  await check(page, "home-390");

  // Campaign page charts: budget spent of planned and tasks per department; withheld counts never shown as numbers.
  await page.setViewportSize(desktop);
  await page.goto(`${root}/campaigns/${campaign.id}`);
  const charts = page.locator("[data-campaign-charts]");
  await expect(charts.getByRole("heading", { name: "Project charts" })).toBeVisible();
  const budget = charts.locator('[data-campaign-card="budget"]');
  await expect(budget).toContainText("$1,250.00");
  await expect(budget).toContainText("of $5,000.00 planned");
  await expect(budget.getByRole("img", { name: "25% of the planned budget spent" })).toBeVisible();
  await expect(budget).toContainText("Remaining$3,750.00");
  const department = charts.locator('[data-campaign-department="general"]');
  await expect(department).toContainText("Whole project");
  await expect(department.getByRole("img", { name: "5 done, 6 open" })).toBeVisible();
  await check(page, "campaign-1440");
  await page.setViewportSize(phone);
  await page.reload();
  await expect(charts.locator('[data-campaign-card="budget"]')).toBeVisible();
  await check(page, "campaign-390");
  expect(errors).toEqual([]);
});
