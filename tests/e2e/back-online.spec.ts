import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { database, seedPlans, signInHere } from "./helpers/reading-plans";
import { saysWhichPage } from "./helpers/offline-page";
import { origin, signIn } from "./helpers/session";

// When the connection comes back, what waited for it happens by itself: the offline screen goes on, a note and reading progress are saved.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

async function worker(page: Page) {
  await page.goto("/sign-in");
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test("the offline screen goes on to the page by itself when the connection is back", async ({ page, context }) => {
  await worker(page);
  await context.setOffline(true);
  await page.goto("/sign-in?personal=1");
  await saysWhichPage(page, () => expect(page.locator("[data-offline-empty]")).toBeVisible());
  await context.setOffline(false);
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\?personal=1$/);
});

test("a note written without a connection is saved when it comes back", async ({ page, context }) => {
  await signIn(page, `note-online-${randomUUID()}@example.invalid`);
  await page.goto("/account/notes/new");
  const title = page.getByPlaceholder("Title").or(page.getByLabel("Title", { exact: true })).first();
  await expect(page.locator(".ProseMirror:visible").first()).toBeVisible();
  await context.setOffline(true);
  await title.fill("Written on the train");
  await expect(page.getByText("Not saved", { exact: true }).first()).toBeVisible();
  await context.setOffline(false);
  await expect.poll(async () => JSON.stringify(await (await page.request.get("/api/account/notes")).json())).toContain("Written on the train");
});

test("reading without a connection says so once and saves the progress when it comes back", async ({ page, context }) => {
  test.setTimeout(300_000);
  const mark = randomUUID().slice(0, 4), planId = (await seedPlans(mark))["Peace in the storm"];
  const email = `reading-online-${randomUUID()}@example.test`;
  await page.goto("/sign-in?personal=1");
  await signInHere(page, email);
  const now = new Date().toISOString().slice(0, 10);
  expect((await page.request.post("/api/account/reading-plans", { headers: { origin }, data: { planId, startDate: now } })).ok()).toBe(true);
  await page.goto(`/bible/plans/${planId}/read?day=1`);
  const parts = page.locator("[data-plan-part]");
  await expect(parts.nth(1)).toHaveAttribute("data-ready", "true");
  await expect(parts.nth(2)).toHaveAttribute("data-ready", "true");
  await context.setOffline(true);
  const scroller = page.locator("[data-plan-scroller]");
  const toEnd = (index: number) => scroller.evaluate((node, at) => {
    const part = node.querySelectorAll<HTMLElement>("[data-plan-part]")[at];
    node.scrollTo({ top: part.offsetTop + part.offsetHeight - node.clientHeight });
  }, index);
  // Back and forth over the three parts, as reading does.
  for (let turn = 0; turn < 4; turn++) for (const index of [0, 1, 2]) { await toEnd(index); await page.waitForTimeout(250); }
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Could not save" })).toHaveCount(1);
  const saved = () => database(async (admin) => JSON.stringify((await admin.query("select parts from personal_reading_plans where plan_id = $1", [planId])).rows[0].parts));
  expect(await saved()).not.toContain("PSA");
  await context.setOffline(false);
  // Without scrolling again.
  await expect.poll(saved).toContain("PSA.117.1-2");
  await expect.poll(saved).toContain("devotional");
  await expect.poll(saved).toContain("PSA.100");
});

test("a course edited without a connection is saved soon after it comes back", async ({ page, context }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `course-online-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const made = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", title: "Foundations", slug: `online-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed" } });
  expect(made.ok()).toBe(true);
  const id = (await made.json()).id as string;
  await page.goto(`/workspaces/${tenant}/products/${id}`);
  const lesson = page.locator("[data-lesson-screen]"), status = lesson.getByRole("status").first();
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="text"]').click();
  await expect(status).toHaveText("Saved");
  await context.setOffline(true);
  await lesson.getByLabel("Lesson title").fill("Welcome home");
  // Long enough for two tries to fail, so the next one is a long way off.
  await page.waitForTimeout(9_000);
  await expect(status).not.toHaveText("Saved");
  await context.setOffline(false);
  await expect(status).toHaveText("Saved", { timeout: 8_000 });
  expect(JSON.stringify(await (await page.request.get(`/api/workspaces/${tenant}/catalog/${id}`)).json())).toContain("Welcome home");
});

test("after saves the server refused for a while, Mark day read sends what was kept", async ({ page }) => {
  test.setTimeout(300_000);
  const mark = randomUUID().slice(0, 4), planId = (await seedPlans(mark))["Peace in the storm"];
  await page.goto("/sign-in?personal=1");
  await signInHere(page, `reading-refused-${randomUUID()}@example.test`);
  expect((await page.request.post("/api/account/reading-plans", { headers: { origin }, data: { planId, startDate: new Date().toISOString().slice(0, 10) } })).ok()).toBe(true);
  // The connection is up; only the server's answer to the progress save fails.
  let down = true;
  await page.route(`**/api/account/reading-plans/${planId}`, (route) => down && route.request().method() === "PATCH" ? route.fulfill({ status: 503, json: {} }) : route.fallback());
  await page.goto(`/bible/plans/${planId}/read?day=1`);
  const parts = page.locator("[data-plan-part]");
  await expect(parts.nth(1)).toHaveAttribute("data-ready", "true");
  await expect(parts.nth(2)).toHaveAttribute("data-ready", "true");
  const scroller = page.locator("[data-plan-scroller]");
  for (const index of [0, 1, 2, 3]) {
    await scroller.evaluate((node, at) => { const part = node.querySelectorAll<HTMLElement>("[data-plan-part]")[at]; node.scrollTo({ top: part.offsetTop + part.offsetHeight - node.clientHeight }); }, index);
    await page.waitForTimeout(400);
  }
  const notice = page.locator("[data-sonner-toast]").filter({ hasText: "Could not save" });
  const button = page.getByRole("button", { name: "Mark day read" });
  const done = () => database(async (admin) => JSON.stringify((await admin.query("select done_days, parts from personal_reading_plans where plan_id = $1", [planId])).rows[0]));
  // Still down: the press says so.
  await expect(notice).toHaveCount(0, { timeout: 30_000 });
  await button.click();
  await expect(notice).toHaveCount(1);
  expect(await done()).not.toContain("PSA");
  down = false;
  await button.click();
  await expect.poll(async () => (JSON.parse(await done()) as { done_days: string[] }).done_days.length).toBe(1);
  await expect(page.locator("[data-plan-day-done]")).toContainText("Day 1 complete");
});
