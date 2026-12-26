import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R4, Tasks (the founder's navigation reference `taskPage`): four count cards (Today, Overdue, Upcoming, Completed), the chips All, Today, Overdue, Upcoming, Completed,
// the rows, and the assignee choice behind •••. The counts are the list's own predicates. Synthetic tasks only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
// "Today" is the ministry's calendar day. The ministry and the browser get a zone where it is now about noon, so the day cannot change while the test runs
// (a run across midnight UTC once moved the task due today into the past). Etc/GMT names carry the opposite sign of the offset.
const noonOffset = 12 - new Date().getUTCHours();
const zone = noonOffset === 0 ? "Etc/GMT" : `Etc/GMT${noonOffset > 0 ? "-" : "+"}${Math.abs(noonOffset)}`;
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", timezoneId: zone });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
const dir = process.env.R4_SHOTS ?? "audit-shots";
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}

test("Tasks on phones: count cards, chips, rows, assignee behind •••", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church", timeZone: zone } })).json()).tenantId as string;
  const day = 86_400_000, today = new Date(Date.now() + 3_600_000);
  // Tasks start unassigned and the list defaults to "assigned to me", so assign each one to the owner (the only member).
  const me = ((await (await page.request.get(`/api/workspaces/${tenant}/crm/tasks?assignee=any`)).json()).members as { id: string }[])[0].id;
  const made: { id: string; version: number }[] = [];
  for (const [title, dueAt] of [["Call the food bank", today], ["Send the volunteer rota", new Date(Date.now() - 2 * day)], ["Book the hall for Easter", new Date(Date.now() + 3 * day)], ["Order welcome packs", new Date(Date.now() + 5 * day)]] as const) {
    const response = await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title, dueAt: dueAt.toISOString(), assigneeUserId: me } });
    expect(response.status()).toBe(201);
    made.push(await response.json());
  }
  // One completed task.
  const done = await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: "Thank the welcome team", assigneeUserId: me } });
  const doneTask = await done.json() as { id: string; version: number };
  expect((await page.request.patch(`/api/workspaces/${tenant}/crm/tasks/${doneTask.id}`, { headers: { origin }, data: { status: "done", version: doneTask.version } })).status()).toBeLessThan(300);

  const main = page.locator("main"), cards = main.locator("[data-task-quick-card]");
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  await expect(cards).toHaveCount(4);
  for (const [id, label, count] of [["today", "Today", "1"], ["overdue", "Overdue", "1"], ["upcoming", "Upcoming", "2"], ["done", "Completed", "1"]] as const) {
    await expect(main.locator(`[data-task-quick-card="${id}"]`)).toContainText(label);
    await expect(main.locator(`[data-task-quick-card="${id}"] b`)).toHaveText(count);
  }
  const chips = main.getByRole("navigation", { name: "Show tasks" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Mine", "Today", "Overdue", "Upcoming", "Completed"]);
  await expect(main.getByRole("button", { name: "Filters", exact: true })).toHaveCount(0);
  await expect(main.locator('[data-phone-slot="count"]')).toHaveClass(/sr-only/);
  await audit(page, "tasks");
  // The reference's rows: the time (or Overdue) at the end, and a row opens the task sheet with Complete, Edit and Close.
  await expect(main.locator("li", { hasText: "Send the volunteer rota" }).locator("[data-task-end]")).toHaveText("Overdue");
  await main.locator("li", { hasText: "Order welcome packs" }).locator("[data-task-row-open]").click();
  const taskSheet = page.getByRole("dialog", { name: "Task" });
  await expect(taskSheet).toContainText("Order welcome packs");
  await expect(taskSheet.locator("[data-task-sheet-line]")).toContainText(/\d{1,2}:\d{2}\s?(AM|PM)/);
  await expect(taskSheet.getByRole("button", { name: "Complete task" })).toBeVisible();
  await expect(taskSheet.getByRole("button", { name: "Edit task" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft((await new AxeBuilder({ page }).include("[data-task-sheet]").analyze()).violations.map((v) => v.id), `task sheet ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/task-sheet-390-${mode}.png` });
  }
  await scheme(page, "light");
  await taskSheet.getByRole("button", { name: "Edit task" }).click();
  await expect(page.getByRole("dialog", { name: "Edit task" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Completing and deleting apply at once and leave an Undo.
  const packs = main.locator("li", { hasText: "Order welcome packs" }), undo = page.getByRole("button", { name: "Undo" });
  await packs.locator("[data-task-row-open]").click();
  await taskSheet.getByRole("button", { name: "Complete task" }).click();
  await expect(packs).toHaveCount(0);
  await expect(page.getByText("Task completed")).toBeVisible();
  await undo.click();
  await expect(packs).toHaveCount(1);
  await expect(packs.getByRole("checkbox")).not.toBeChecked();
  await expect(packs.getByRole("checkbox")).toBeEnabled();
  await expect(undo).toHaveCount(0);
  await packs.locator("[data-task-row-open]").click();
  await taskSheet.getByRole("button", { name: "Delete task" }).click();
  await expect(taskSheet).toHaveCount(0);
  await expect(packs).toHaveCount(0);
  await expect(page.getByText("Task deleted")).toBeVisible();
  await undo.click();
  await expect(packs).toHaveCount(1);

  // A card opens the list with that chip: Overdue shows only the overdue task.
  await main.locator('[data-task-quick-card="overdue"]').click();
  await expect(page).toHaveURL(/due=overdue/);
  await expect(chips.getByRole("button", { name: "Overdue" })).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByText("Call the food bank")).toHaveCount(0);
  await expect(main.getByText("Send the volunteer rota")).toBeVisible();
  await chips.getByRole("button", { name: "Completed" }).click();
  await expect(main.getByText("Thank the welcome team")).toBeVisible();
  await audit(page, "tasks-completed");

  // A view-only member opens the same sheet, with Close only.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), viewer = await context.newPage();
  const email = await signIn(viewer, `viewer-${Date.now()}@example.test`);
  expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "viewer" } })).status()).toBe(200);
  await viewer.goto(`/workspaces/${tenant}/crm/tasks?assignee=any`);
  await viewer.locator("main li", { hasText: "Send the volunteer rota" }).locator("[data-task-row-open]").click();
  const view = viewer.getByRole("dialog", { name: "Task" });
  await expect(view.locator("[data-task-sheet-line]")).toContainText(/Overdue · .+\d{1,2}:\d{2}\s?(AM|PM)/);
  await expect(view.getByRole("button", { name: "Close" }).last()).toBeVisible();
  await expect(view.getByRole("button", { name: /Complete task|Edit task/ })).toHaveCount(0);
  await context.close();

  // The assignee choice and the add are behind •••.
  await main.locator("[data-phone-more]").click();
  const sheet = page.getByRole("dialog", { name: "Tasks" });
  await expect(sheet.getByRole("button", { name: /Add task/ })).toBeVisible();
  await expect(sheet.getByLabel("Assignee")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Due soonest" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "Newest first" }).click();
  await expect(page).toHaveURL(/sort=-created/);
});
