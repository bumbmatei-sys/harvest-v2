import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// The ministry Home's counts as one flat row ("Minimal metrics"): real counts and links, red only when something is overdue, what the person may not
// read is left out, and no sideways scroll on narrow phones or with very large text. Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
test.skip(!unifiedNavOn, "the new Home body ships with the unified menu");

const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
const row = (page: Page) => page.locator("[data-ministry-home-body] [data-home-quick]");
const metric = (page: Page, id: string) => row(page).locator(`[data-home-quick-card="${id}"]`);
const red = (page: Page) => row(page).locator(".text-destructive");
const ministry = async (page: Page) => (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
const fits = (page: Page) => page.evaluate(() => {
  const cut = [...document.querySelectorAll("[data-home-quick] a span")].filter((node) => node.scrollWidth > node.clientWidth + 0.5).map((node) => node.textContent);
  const main = document.querySelector("main")!;
  return { cut, page: document.documentElement.scrollWidth <= window.innerWidth, main: main.scrollWidth <= main.clientWidth };
});

test("a busy ministry: one flat row with real counts, real links, red only for overdue, and a progress line only for real project tasks", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page), root = `/workspaces/${tenant}`, api = `/api${root}`;
  const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0].id;
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  expect((await post(page, `${api}/crm/tasks`, { title: "Call the new family", assigneeUserId: me, dueAt: ago(26 * 60) })).status()).toBe(201);
  const campaign = (await (await post(page, `${api}/campaigns`, { name: "Spring mission", type: "conference" }, { "idempotency-key": randomUUID() })).json()).id as string;
  const empty = (await (await post(page, `${api}/campaigns`, { name: "Summer camp", type: "conference" }, { "idempotency-key": randomUUID() })).json()).id as string;
  for (const [title, status] of [["Book the hall", "done"], ["Print the programs", "todo"]]) {
    expect((await post(page, `${api}/campaigns/${campaign}/boards/tasks`, { board: "general", title, status })).status()).toBe(201);
  }

  await page.goto(`${root}/home`);
  await expect(row(page).locator("[data-home-quick-card]")).toHaveCount(4);
  for (const [id, label, count, sub, href] of [
    ["tasks", "Tasks", "1", "1 overdue", `${root}/crm/tasks?assignee=me`],
    ["followUps", "Follow-ups", "0", "To do", `${root}/connect/follow-up`],
    ["messages", "Messages", "0", "Unread", `${root}/communities`],
    ["events", "Events", "0", "Upcoming", `${root}/events`],
  ]) {
    await expect(metric(page, id).locator("span")).toHaveText([count, label, sub]);
    await expect(metric(page, id)).toHaveAttribute("href", href);
    const box = (await metric(page, id).boundingBox())!;
    expect(Math.min(box.width, box.height), id).toBeGreaterThanOrEqual(44);
  }
  await expect(red(page)).toHaveText(["1 overdue"]);
  // Flat: no card around the row and no box behind a count.
  const painted = await row(page).evaluate((el) => [el, ...el.querySelectorAll("ul, li, a, svg")]
    .filter((node) => { const style = getComputedStyle(node); return style.boxShadow !== "none" || style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.backgroundImage !== "none"; }).length);
  expect(painted).toBe(0);
  // All four stand on one line, the same width.
  const boxes = await Promise.all(["tasks", "followUps", "messages", "events"].map(async (id) => (await metric(page, id).boundingBox())!));
  expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
  expect(Math.max(...boxes.map((box) => box.width)) - Math.min(...boxes.map((box) => box.width))).toBeLessThan(2);

  // A line of progress only where a project has tasks to count.
  const project = (name: string) => page.locator("[data-home-project]").filter({ hasText: name });
  await expect(project("Spring mission").locator("[data-home-progress]")).toHaveAttribute("data-slot", "progress");
  await expect(project("Spring mission")).toContainText("50%");
  await expect(project("Summer camp").locator("[data-home-progress]")).toHaveCount(0);
  await expect(project("Summer camp").locator("a")).toHaveAttribute("href", `${root}/campaigns/${empty}`);

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await fits(page), `at ${width}`).toEqual({ cut: [], page: true, main: true });
  }
  // Text at twice the size: the counts wrap onto more lines and nothing is cut or pushed sideways.
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await fits(page), `200% at ${width}`).toEqual({ cut: [], page: true, main: true });
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });

  // Keyboard: the four are in reading order, show focus, and open with Enter.
  await page.setViewportSize({ width: 390, height: 844 });
  await metric(page, "tasks").focus();
  for (const id of ["followUps", "messages", "events"]) {
    await page.keyboard.press("Tab");
    await expect(metric(page, id)).toBeFocused();
    expect(await metric(page, id).evaluate((el) => getComputedStyle(el).boxShadow), id).not.toBe("none");
  }
  await page.keyboard.press("Enter");
  await page.waitForURL(`**${root}/events`);

  // Tasks keeps its own cards, not this row.
  await page.goto(`${root}/crm/tasks?assignee=me`);
  await expect(page.locator("[data-task-quick-card]").first()).toBeVisible();
  await expect(page.locator("[data-home-quick]")).toHaveCount(0);
});

test("an empty ministry shows zeros and nothing red; somebody who may not work follow-ups gets the others sharing the width", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const own = await ministry(page);
  await page.goto(`/workspaces/${own}/home`);
  await expect(row(page).locator("[data-home-quick-card]")).toHaveCount(4);
  for (const id of ["tasks", "followUps", "messages", "events"]) await expect(metric(page, id).locator("span").first()).toHaveText("0");
  await expect(metric(page, "tasks")).toContainText("Due today");
  await expect(red(page)).toHaveCount(0);
  await expect(page.locator("[data-home-progress]")).toHaveCount(0);

  // Another ministry, joined as a viewer: no follow-up work for them.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const viewer = await context.newPage(), address = await signIn(viewer);
    const added = await page.request.put(`/api/workspaces/${own}/members`, { headers: { origin }, data: { email: address, role: "viewer" } });
    expect(added.status()).toBe(200);
    await viewer.goto(`/workspaces/${own}/home`);
    await expect(row(viewer).locator("[data-home-quick-card]")).toHaveCount(3);
    await expect(metric(viewer, "followUps")).toHaveCount(0);
    const boxes = await Promise.all(["tasks", "messages", "events"].map(async (id) => (await metric(viewer, id).boundingBox())!));
    const whole = (await row(viewer).boundingBox())!;
    expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
    expect(Math.abs(boxes.reduce((sum, box) => sum + box.width, 0) - whole.width)).toBeLessThan(4);
  } finally { await context.close(); }
});
