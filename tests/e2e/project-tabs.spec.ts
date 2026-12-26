import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { pageTools } from "../../src/lib/campaign-wizard";
import { expectFullWidthShell } from "./helpers/layout";

test.use({ reducedMotion: "reduce" });
const shots = process.env.PROJECT_SHOTS ?? "test-results/project-tabs";
const sizes = [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1440, height: 1000 }] as const;
const tabNames = ["Overview", "Tasks", "Team", "Budget"] as const;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function post(page: Page, url: string, data: unknown, headers: Record<string, string> = {}) {
  return page.request.post(url, { headers: { origin, ...headers }, data });
}
async function member(browser: Browser, name: string) {
  const context = await browser.newContext({ baseURL: origin, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page, `${name}-${randomUUID()}@example.test`);
  return { context, page, email };
}
/** "Tools" under the project's •••: a row of the phone's drawer, an item of the menu from 1024px. */
const toolsEntry = (page: Page) => page.getByRole("button", { name: "Tools" }).or(page.getByRole("menuitem", { name: "Tools" }));
/** On a phone the open team is its own screen: back returns to the project and its tabs. */
async function leaveTeam(page: Page, width: number) {
  if (width >= 1024) return;
  await page.locator("[data-project-team]").getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
}
async function colorMode(page: Page, mode: "light" | "dark") {
  await page.evaluate((value) => localStorage.setItem("harvest-color-mode", value), mode);
  await page.reload();
}
async function clean(page: Page) {
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expectFullWidthShell(page);
  expect((await new AxeBuilder({ page }).include("#main-content").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
}
async function tapTargets(page: Page, width: number) {
  if (width >= 1024) return;
  const small = await page.locator("[role=tab]").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).filter((box) => box.height < 43.5).length);
  expect(small).toBe(0);
}

test("project screen: summary, four tabs, light and dark at 390 and 1440, owner, admin and member", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const admin = await member(browser, "admin"), plain = await member(browser, "member");
  try {
    await signIn(page);
    const tenantId = (await (await post(page, "/api/workspaces", { audience: "church", name: "Synthetic Grace Church" })).json()).tenantId as string;
    for (const [email, role] of [[admin.email, "admin"], [plain.email, "member"]] as const) expect((await page.request.put(`/api/workspaces/${tenantId}/members`, { headers: { origin }, data: { email, role } })).status()).toBe(200);
    const api = `/api/workspaces/${tenantId}`, root = `/workspaces/${tenantId}`;
    // Finish a wizard draft, so the campaign has its department boards and teams, as every real campaign does.
    const drafts = `${api}/campaigns/drafts`;
    const draft = await (await post(page, drafts, { type: "local_outreach" }, { "Idempotency-Key": randomUUID() })).json();
    const step = async (version: number, name: string, data: unknown) => (await (await page.request.patch(`${drafts}/${draft.id}`, { headers: { origin }, data: { version, step: name, data } })).json()).version as number;
    let version = await step(draft.version, "basics", { name: "Synthetic Spring Outreach", description: "A shared plan for our local outreach team.", mission: null });
    version = await step(version, "place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" });
    version = await step(version, "leaders", { departments: ["prayer_intercession"] });
    // Every tool with a place on the screen, so all four tabs and figures show.
    version = await step(version, "tools", { modules: [...pageTools] });
    const finished = await post(page, `${drafts}/${draft.id}/finish`, { version });
    expect(finished.status(), await finished.text()).toBe(200);
    const campaign = { id: (await finished.json()).campaignId as string };
    const capi = `${api}/campaigns/${campaign.id}`, url = `${root}/campaigns/${campaign.id}`;
    const step2 = async (target: { id: string; version: number }, name: string, data: unknown, at = target.version) => (await (await page.request.patch(`${drafts}/${target.id}`, { headers: { origin }, data: { version: at, step: name, data } })).json()).version as number;
    for (const [title, status] of [["Book the hall", "done"], ["Print the flyers", "done"], ["Recruit greeters", "in_progress"], ["Plan the prayer walk", "todo"]] as const) {
      const created = await post(page, `${capi}/boards/tasks`, { board: "prayer_intercession", title, status });
      expect(created.status(), await created.text()).toBe(201);
    }
    expect((await post(page, `${capi}/boards/milestones`, { board: "prayer_intercession", title: "Launch weekend", dueDate: day(20) })).status()).toBe(201);
    const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0].id;
    expect((await post(page, `${capi}/team`, { action: "add", department: "prayer_intercession", userId: me, leader: true })).status()).toBe(200);
    expect((await post(page, `${capi}/budget/lines`, { category: "venue", plannedCents: "500000" })).status()).toBe(201);
    expect((await post(page, `${capi}/budget/expenses`, { spentOn: day(-1), amountCents: "125000", category: "venue", description: "Synthetic hall deposit" })).status()).toBe(201);

    for (const mode of ["light", "dark"] as const) for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(url);
      await colorMode(page, mode);
      const name = `${size.name}-${mode}`;
      const heading = page.getByRole("heading", { level: 1, name: "Synthetic Spring Outreach" });
      await expect(heading).toBeVisible();
      const summary = page.locator("[data-project-summary]");
      await expect(summary).toContainText("Local Outreach");
      await expect(summary.locator("[data-project-status]")).toHaveText("Planning");
      await expect(summary).toContainText("2 of 4 tasks completed · 50%");
      await expect(summary.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
      // The record tabs: four pills, no hidden later tabs, and no section pills in the screen.
      const tabs = page.getByRole("tablist", { name: "Project sections" });
      for (const label of tabNames) await expect(tabs.getByRole("tab", { name: label, exact: true })).toBeVisible();
      for (const later of ["Events", "People", "Content", "Files"]) await expect(tabs.getByRole("tab", { name: later, exact: true })).toHaveCount(0);
      await expect(tabs.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
      await tapTargets(page, size.width);

      // Overview: four figures (2x2 on a phone) and the upcoming milestones.
      if (size.width < 640) {
        // Nothing moves once the screen is there: the header keeps its height when its menu button arrives.
        await page.reload();
        await expect(page.locator("[data-project-metrics]")).toBeVisible();
        const tops = await page.evaluate(async () => {
          const seen = new Set<number>();
          for (let i = 0; i < 20; i++) { seen.add(Math.round(document.querySelector("main")!.getBoundingClientRect().top)); await new Promise((resolve) => setTimeout(resolve, 50)); }
          return [...seen];
        });
        expect(tops).toHaveLength(1);
      }
      const metrics = page.locator("[data-project-metrics]");
      await expect(metrics.locator("[data-metric=tasks]")).toContainText("2 of 4");
      await expect(metrics.locator("[data-metric=team]")).toContainText("1");
      await expect(metrics.locator("[data-metric=raised]")).toContainText("—");
      await expect(metrics.locator("[data-metric=events]")).toContainText("0");
      if (size.width < 640) {
        const [first, third] = await Promise.all([metrics.locator("[data-metric=tasks]").boundingBox(), metrics.locator("[data-metric=raised]").boundingBox()]);
        expect(third!.y).toBeGreaterThan(first!.y + first!.height - 1);
        const second = await metrics.locator("[data-metric=team]").boundingBox();
        expect(Math.abs(second!.y - first!.y)).toBeLessThan(2);
      }
      await expect(page.locator("[data-project-milestones]")).toContainText("Launch weekend");
      if (size.width >= 1024) {
        // At 1024, four cards in a row, a long figure name wraps and is never cut.
        await page.setViewportSize({ width: 1024, height: size.height });
        const cut = await metrics.locator("p span").evaluateAll((spans) => spans.filter((span) => span.scrollWidth > span.clientWidth).map((span) => span.textContent));
        expect(cut).toEqual([]);
        await page.screenshot({ path: `${shots}/${name}-overview-1024.png`, fullPage: true });
        await page.setViewportSize({ width: size.width, height: size.height });
      }
      await clean(page);
      await page.screenshot({ path: `${shots}/${name}-overview.png`, fullPage: true });

      for (const label of ["Tasks", "Team", "Budget"] as const) {
        await tabs.getByRole("tab", { name: label, exact: true }).click();
        await expect(tabs.getByRole("tab", { name: label, exact: true })).toHaveAttribute("aria-selected", "true");
        const panel = page.locator(`[data-project-panel=${label.toLowerCase()}]`);
        // On a phone the team is a screen of its own over the page, which leaves its tab panel with no size of its own.
        await expect(label === "Team" && size.width < 1024 ? panel.locator("[data-project-team]") : panel).toBeVisible();
        await expect(page.locator("[data-project-panel=overview]")).toBeHidden();
        if (label === "Tasks") await expect(panel).toContainText("Plan the prayer walk");
        // On a phone the board picker has its own row, so the board's name is not cut.
        if (label === "Tasks" && size.width < 640) expect((await panel.locator("#campaign-board").boundingBox())!.width).toBeGreaterThan(size.width - 80);
        if (label === "Team") { await expect(panel.locator('[data-team-group="Prayer & intercession"] [data-team-member]')).toContainText("Leader"); }
        if (label === "Budget") { await expect(panel).toContainText("Planned"); await expect(panel).toContainText("$5,000"); await expect(panel).toContainText("$1,250"); await expect(panel.getByRole("button", { name: "Add expense" })).toBeVisible(); await expect(panel.locator("[data-budget-lines]")).toContainText("Budget remaining"); await expect(panel.getByRole("link", { name: "Record gift" })).toHaveAttribute("href", `${root}/giving/ledger?tab=budget&campaign=${campaign.id}&record=gift`); await expect(panel.getByRole("link", { name: "Record expense" })).toHaveAttribute("href", `${root}/giving/ledger?tab=budget&campaign=${campaign.id}&record=expense`); }
        // On a phone the team is its own full screen, edge to edge, so only the shell's widths don't apply to it.
        if (label === "Team" && size.width < 1024) expect((await new AxeBuilder({ page }).include("#main-content").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
        else await clean(page);
        await page.screenshot({ path: `${shots}/${name}-${label.toLowerCase()}.png`, fullPage: true });
        if (label === "Team") await leaveTeam(page, size.width);
      }
      // Tiles, milestones, team rows and the options sheet.
      await tabs.getByRole("tab", { name: "Overview", exact: true }).click();
      await metrics.locator("[data-metric=tasks]").click();
      await expect(tabs.getByRole("tab", { name: "Tasks", exact: true })).toHaveAttribute("aria-selected", "true");
      await tabs.getByRole("tab", { name: "Overview", exact: true }).click();
      await page.locator("[data-project-milestones] button").first().click();
      const sheet = page.locator("[data-project-sheet]");
      await expect(sheet).toContainText("Launch weekend");
      await expect(sheet).toContainText("Prayer & intercession");
      await clean(page);
      await sheet.getByRole("button", { name: "View tasks" }).click();
      await expect(tabs.getByRole("tab", { name: "Tasks", exact: true })).toHaveAttribute("aria-selected", "true");
      await tabs.getByRole("tab", { name: "Team", exact: true }).click();
      await page.locator("[data-team-member]").first().click();
      await expect(page.locator("[data-team-person]")).toContainText("Tasks");
      await page.keyboard.press("Escape");
      await leaveTeam(page, size.width);
      await page.getByRole("button", { name: "Project options" }).click();
      // A menu from 1024px, a sheet below it.
      await page.getByRole("menuitem", { name: "View team" }).or(page.getByRole("button", { name: "View team" })).click();
      await expect(tabs.getByRole("tab", { name: "Team", exact: true })).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("[data-project-sheet]")).toHaveCount(0);
      // Arrow keys move between tabs (the shared Tabs), and the open tab follows the address after mount.
      await tabs.getByRole("tab", { name: "Budget", exact: true }).focus();
      await page.keyboard.press("ArrowLeft");
      await expect(tabs.getByRole("tab", { name: "Team", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(tabs.getByRole("tab", { name: "Team", exact: true })).toHaveAttribute("aria-selected", "true");
      await page.evaluate(() => window.history.pushState(null, "", `${location.pathname}?tab=budget`));
      await expect(tabs.getByRole("tab", { name: "Budget", exact: true })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toHaveCount(1);
      await expect(page.getByRole("tabpanel", { name: "Budget" })).toBeVisible();
      // A reload or shared link lands on the tab in the address.
      await expect(page).toHaveURL(/tab=budget/);
      await page.reload();
      await expect(tabs.getByRole("tab", { name: "Budget", exact: true })).toHaveAttribute("aria-selected", "true");
    }

    // Admin sees what an owner sees; a member reads every tab but changes no budget.
    for (const [who, canManage] of [[admin, true], [plain, false]] as const) {
      for (const size of sizes) {
        await who.page.setViewportSize({ width: size.width, height: size.height });
        await who.page.goto(`${url}?tab=budget`);
        const tabs = who.page.getByRole("tablist", { name: "Project sections" });
        for (const label of tabNames) await expect(tabs.getByRole("tab", { name: label, exact: true })).toBeVisible();
        const panel = who.page.locator("[data-project-panel=budget]");
        await expect(panel).toContainText("Planned");
        await expect(panel.getByRole("button", { name: "Add expense" })).toHaveCount(canManage ? 1 : 0);
        await expect(panel.getByRole("link", { name: /Record (gift|expense)/ })).toHaveCount(canManage ? 2 : 0);
        await who.page.screenshot({ path: `${shots}/${who === admin ? "admin" : "member"}-${size.name}-budget.png`, fullPage: true });
        await clean(who.page);
        await tabs.getByRole("tab", { name: "Tasks", exact: true }).click();
        await expect(who.page.locator("[data-project-panel=tasks]")).toContainText("Recruit greeters");
        await tabs.getByRole("tab", { name: "Team", exact: true }).click();
        await expect(who.page.locator('[data-project-panel=team] [data-team-group="Prayer & intercession"]')).toBeVisible();
        await leaveTeam(who.page, size.width);
        await tabs.getByRole("tab", { name: "Overview", exact: true }).click();
        await expect(who.page.locator("[data-project-metrics] [data-metric=tasks]")).toContainText("2 of 4");
        await expect(who.page.getByRole("button", { name: /Activate|Return to draft/ })).toHaveCount(canManage && size.width >= 1024 ? 1 : 0);
        await who.page.getByRole("button", { name: "Project options" }).click();
        // From 1024px a menu (the status choices under their label); below it, a sheet with a Change status row.
        if (size.width >= 1024) {
          const menu = who.page.locator("[data-project-menu]");
          await expect(menu.getByRole("menuitem", { name: "Back to projects" })).toBeVisible();
          await expect(menu.getByText("Change status")).toHaveCount(canManage ? 1 : 0);
        } else {
          await expect(who.page.getByRole("button", { name: "Change status" })).toHaveCount(canManage ? 1 : 0);
          await expect(who.page.getByRole("link", { name: "Back to projects" }).last()).toBeVisible();
        }
        await who.page.keyboard.press("Escape");
      }
    }
    // The tools decide what the screen shows: an owner turns Budget off and back on from the header's menu; a member is not offered the choice.
    await plain.page.goto(url);
    await plain.page.getByRole("button", { name: "Project options" }).click();
    await expect(toolsEntry(plain.page)).toHaveCount(0);
    await plain.page.keyboard.press("Escape");
    // A tool that already holds something cannot be hidden: the budget has lines, so its switch is locked and says why.
    await page.goto(url);
    await page.getByRole("button", { name: "Project options" }).click();
    await toolsEntry(page).click();
    const sheet = page.locator("[data-project-sheet]");
    await expect(sheet.getByRole("switch", { name: "Budget", exact: true })).toBeDisabled();
    await expect(sheet.getByText("Has data, stays shown").first()).toBeVisible();
    await page.keyboard.press("Escape");
    expect((await page.request.put(`${capi}/tools`, { headers: { origin }, data: { modules: [] } })).status()).toBe(200);
    await page.goto(url);
    await expect(page.getByRole("tablist", { name: "Project sections" }).getByRole("tab")).toHaveText([...tabNames, "Report"]);
    // An empty Local Outreach project has no Budget tab until it is added under Tools.
    const fresh = await post(page, drafts, { type: "local_outreach" }, { "Idempotency-Key": randomUUID() });
    const second = await fresh.json();
    let next = await step2(second, "basics", { name: "Synthetic autumn outreach", description: null, mission: null });
    next = await step2(second, "place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-09-01", endDate: "2027-09-02", timeZone: "America/Santiago", structure: "single" }, next);
    expect((await post(page, `${drafts}/${second.id}/invitations`, { department: "volunteers", role: "member", email: "synthetic-invitee@example.test" })).status()).toBe(201);
    const made = await post(page, `${drafts}/${second.id}/finish`, { version: next });
    const secondId = (await made.json()).campaignId as string;
    for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${root}/campaigns/${secondId}`);
      const tabs = page.getByRole("tablist", { name: "Project sections" });
      const budgetTool = async (on: boolean) => {
        await page.getByRole("button", { name: "Project options" }).click();
        await toolsEntry(page).click();
        const toggle = sheet.getByRole("switch", { name: "Budget", exact: true });
        await expect(toggle).toHaveAttribute("aria-checked", String(!on));
        await toggle.click();
        if (on) await page.screenshot({ path: `${shots}/${size.name}-tools.png` });
        await sheet.getByRole("button", { name: "Save tools" }).click();
        await expect(sheet).toHaveCount(0);
        await expect(tabs.getByRole("tab", { name: "Budget", exact: true })).toHaveCount(on ? 1 : 0);
      };
      await expect(tabs.getByRole("tab", { name: "Budget", exact: true })).toHaveCount(0);
      await budgetTool(true);
      await budgetTool(false);
    }
    // With only the budget tool and nothing recorded, there is no progress, milestone or task figure.
    expect((await page.request.put(`${api}/campaigns/${secondId}/tools`, { headers: { origin }, data: { modules: ["budget_expenses"] } })).status()).toBe(200);
    await page.goto(`${root}/campaigns/${secondId}`);
    await expect(page.locator("[data-project-summary]").getByRole("progressbar")).toHaveCount(0);
    await expect(page.locator("[data-project-milestones]")).toHaveCount(0);
    await expect(page.locator("[data-metric=tasks], [data-metric=events]")).toHaveCount(0);
    // An open invitation is something the team holds, so its tab stays.
    await expect(page.getByRole("tablist", { name: "Project sections" }).getByRole("tab")).toHaveText(["Overview", "Team", "Budget", "Report"]);
    await clean(page);
    // Everything off and nothing recorded: only the overview and the report, which every project has, and no empty setup block.
    const bare = (await (await post(page, `${api}/campaigns`, { name: "Synthetic bare project", type: "custom_project" }, { "Idempotency-Key": randomUUID() })).json()).id as string;
    expect((await page.request.put(`${api}/campaigns/${bare}/tools`, { headers: { origin }, data: { modules: [] } })).status()).toBe(200);
    await page.goto(`${root}/campaigns/${bare}`);
    await expect(page.locator("[data-project-summary]")).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Project sections" }).getByRole("tab")).toHaveText(["Overview", "Report"]);
    await expect(page.getByRole("heading", { name: "Project setup" })).toHaveCount(0);
    await clean(page);
    await page.screenshot({ path: `${shots}/phone-bare.png`, fullPage: true });
    // The three project types on the start screen, for the record.
    for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${root}/campaigns/new`);
      for (const type of ["Fundraiser", "Church planting", "Course launch"]) await expect(page.getByRole("radio", { name: new RegExp(type) })).toBeVisible();
      await page.screenshot({ path: `${shots}/${size.name}-types.png`, fullPage: true });
    }

    expect(errors).toEqual([]);
  } finally {
    await admin.context.close();
    await plain.context.close();
  }
});
