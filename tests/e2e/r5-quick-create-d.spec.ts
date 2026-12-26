import { mkdir } from "node:fs/promises";
import { pickDay } from "./helpers/date-field";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// Quick create D (founder, 22 Dec 2026: more than a title): Task, Event, Community, Course and Fundraiser open as short drawers over their existing
// services and save drafts. Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the Create sheet rows ship with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "[role=dialog]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("Quick create: task, event, community, course and fundraiser drawers save drafts with what was typed", async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, root = `/workspaces/${tenant}`;
  const get = async <T,>(path: string) => await (await page.request.get(`${api}/${path}`)).json() as T;
  const open = async (kind: string, check = true) => {
    await page.goto(`${root}/home`);
    const plus = page.locator("[data-phone-create]");
    await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await plus.click();
    await page.locator(`[data-create-kind="${kind}"]`).click();
    const sheet = page.locator(`[data-quick-create="${kind}"]`);
    if (check) await expect(sheet).toBeVisible();
    return sheet;
  };

  const task = await open("task");
  await task.getByLabel("Title").fill("Book the hall");
  await pickDay(task.getByRole("button", { name: "Due date", exact: true }), new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10));
  await task.getByRole("button", { name: "More details" }).click();
  await task.getByLabel("Priority").selectOption("high");
  await task.getByLabel("Notes").fill("Ask about chairs.");
  await audit(page, "quick-task");
  await task.getByRole("button", { name: "Create task" }).click();
  await expect(task).toBeHidden();
  await expect(page.getByText("Task added")).toBeVisible();
  const tasks = await get<{ tasks: { title: string; priority: string; assigneeName?: string | null }[] }>("crm/tasks");
  expect(tasks.tasks.find((row) => row.title === "Book the hall")).toMatchObject({ priority: "high" });

  const event = await open("event");
  await event.getByLabel("Name").fill("Youth night");
  await event.getByLabel("Place or online link").fill("Main hall");
  await event.getByLabel("Short description").fill("Food and worship.");
  await audit(page, "quick-event");
  await event.getByRole("button", { name: "Save draft" }).click();
  await expect(event).toBeHidden();
  await page.goto(`${root}/events?filter=drafts`);
  await expect(page.locator("main").getByRole("link", { name: /Youth night/ })).toBeVisible();

  const community = await open("community");
  await community.getByLabel("Name").fill("Young Adults");
  await community.getByLabel("Short description").fill("Tuesday evenings.");
  await community.getByLabel("Who can join").selectOption("apply");
  await audit(page, "quick-community");
  await community.getByRole("button", { name: "Open full editor" }).click();
  await expect(page).toHaveURL(/\/communities\/[0-9a-f-]{36}\/edit$/);
  const communityId = page.url().split("/communities/")[1].split("/")[0];
  expect(JSON.stringify(await get(`communities/${communityId}`))).toContain("\"allowApply\":true");

  // Back from the editor, Create offers the same draft instead of a second blank form.
  await page.goBack();
  await expect(page).toHaveURL(/\/home$/);
  await page.locator("[data-phone-create]").click();
  await page.locator('[data-create-kind="community"]').click();
  const resume = page.locator('[data-quick-create="resume"]');
  await expect(resume).toContainText("Young Adults");
  await audit(page, "quick-resume");
  await resume.getByRole("button", { name: "Open the draft" }).click();
  await expect(page).toHaveURL(new RegExp(`/communities/${communityId}/edit$`));
  expect((await get<{ name: string }[]>("communities")).filter((row) => row.name === "Young Adults")).toHaveLength(1);

  // A lost answer: the next try sends the same address again, so nothing second is made, from either button.
  const lose = async (path: string) => page.route(path, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort("failed");
  });
  for (const [kind, label, name, path, button] of [["community", "Name", "Lost community", "**/communities", "Save draft"], ["course", "Title", "Lost course", "**/catalog", "Open full editor"]] as const) {
    await open(kind, false);
    // The community opened in its editor above is offered first; start a new one.
    const fresh = page.locator('[data-quick-create="resume"]');
    if (await fresh.isVisible()) await fresh.getByRole("button", { name: "Start a new one" }).click();
    const form = page.locator(`[data-quick-create="${kind}"]`);
    await lose(path);
    await form.getByLabel(label, { exact: true }).fill(name);
    await form.getByRole("button", { name: button }).click();
    await expect(form.getByRole("alert")).toContainText("may already be saved");
    await page.unroute(path);
    await form.getByRole("button", { name: button }).click();
    await expect(form.getByRole("alert")).toContainText("may already be saved");
    await expect(form.getByRole("link", { name: "Check the list" })).toBeVisible();
  }
  expect((await get<{ name: string }[]>("communities")).filter((row) => row.name === "Lost community")).toHaveLength(1);
  expect(JSON.stringify(await get("catalog")).split("Lost course").length - 1).toBe(1);

  // A task has no address to repeat, so its drawer blocks a second try.
  let posts = 0;
  await page.route("**/crm/tasks", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts += 1;
    await route.fetch();
    await route.abort("failed");
  });
  const again = await open("task");
  await again.getByLabel("Title").fill("Lost task");
  await again.getByRole("button", { name: "Create task" }).click();
  await expect(again.getByRole("alert")).toContainText("may already be saved");
  await expect(again.getByRole("button", { name: "Create task" })).toBeDisabled();
  expect(posts).toBe(1);
  await page.unroute("**/crm/tasks");

  const course = await open("course");
  await course.getByLabel("Title").fill("Foundations");
  await course.getByLabel("Short description").fill("Eight lessons.");
  await audit(page, "quick-course");
  await course.getByRole("button", { name: "Open full editor" }).click();
  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);

  const fundraiser = await open("fundraiser");
  await fundraiser.getByLabel("Name").fill("Roof repair");
  await fundraiser.getByLabel("Goal").fill("2500.00");
  await fundraiser.getByLabel("Short description").fill("Before winter.");
  await audit(page, "quick-fundraiser");
  await fundraiser.getByRole("button", { name: "Save draft" }).click();
  await expect(fundraiser).toBeHidden();
  expect(JSON.stringify(await get("fundraising"))).toContain("250000");

  // Late in the evening the offered end is past midnight: it is the next day, not an error.
  const late = new Date();
  late.setHours(22, 30, 0, 0);
  await page.clock.setFixedTime(late);
  const night = await open("event");
  await expect(night.getByLabel("Starts")).toHaveValue("23:00");
  await expect(night.getByLabel("Ends")).toHaveValue("00:00");
  await night.getByLabel("Name").fill("Night prayer");
  await night.getByRole("button", { name: "Save draft" }).click();
  await expect(night).toBeHidden();
});

test("Quick create: the person, expense, project and document drawers on a phone", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  // The Project row keeps its registry id.
  for (const [row, kind, title] of [["person", "person", "New person"], ["expense", "expense", "Add expense"], ["campaign", "project", "New project"], ["document", "document", "New document"]] as const) {
    await page.goto(`/workspaces/${tenant}/home`);
    const plus = page.locator("[data-phone-create]");
    await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await plus.click();
    await page.locator(`[data-create-kind="${row}"]`).click();
    const sheet = page.locator(`[data-quick-create="${kind}"]`);
    await expect(sheet).toBeVisible();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await audit(page, `quick-${kind}`);
  }
});
