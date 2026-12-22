import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// The ministry's own calendar on wide screens, without any connected account: events and tasks, month and week, filter, the New menu and the quiet
// way to connect. The phone keeps its list. Synthetic data only; screenshots are written under test-results.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });
const headers = { origin }, dir = "test-results/desktop-calendar";

async function shots(page: Page, name: string) {
  for (const width of [1440, 1280] as const) for (const mode of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await page.mouse.move(0, 0); // no hover fill left from the last click
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png`, fullPage: true });
  }
}

test("desktop calendar without a connected account: events and tasks, month and week, filter, New, connect", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu keeps the Office calendar");
  test.setTimeout(420_000);
  await signIn(page);
  const userId = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Calendar Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, root = `/workspaces/${tenant}`;
  const soon = new Date(Date.now() + 2 * 86_400_000); soon.setUTCHours(11, 0, 0, 0);
  const eventUrl = `${api}/events/${randomUUID()}`;
  expect((await page.request.put(eventUrl, { headers, data: { version: 0, title: "Synthetic Sunday gathering", description: "", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null,
    startsAt: soon.toISOString(), endsAt: new Date(soon.getTime() + 3_600_000).toISOString() } })).ok()).toBe(true);
  expect((await page.request.patch(eventUrl, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  const task = await page.request.post(`${api}/crm/tasks`, { headers, data: { title: "Synthetic partner call", assigneeUserId: userId, dueAt: new Date(soon.getTime() + 3 * 3_600_000).toISOString() } });
  expect(task.status()).toBe(201);
  const day = soon.toISOString().slice(0, 10);

  await page.goto(`${root}/calendar?date=${day}`);
  const calendar = page.locator("[data-ministry-calendar]");
  await expect(calendar).toBeVisible();
  await expect(calendar).toContainText("Synthetic partner call");
  await expect(calendar).toContainText("Synthetic Sunday gathering");
  await shots(page, "month");

  await calendar.getByRole("radio", { name: "Events" }).click();
  await expect(calendar).not.toContainText("Synthetic partner call");
  await expect(calendar).toContainText("Synthetic Sunday gathering");
  await calendar.getByRole("radio", { name: "Tasks" }).click();
  await expect(calendar).not.toContainText("Synthetic Sunday gathering");
  await expect(calendar).toContainText("Synthetic partner call");
  await calendar.getByRole("radio", { name: "All" }).click();

  await calendar.getByRole("radio", { name: "Week" }).click();
  await expect(page).toHaveURL(/show=week/);
  await expect(calendar).toHaveAttribute("data-view", "week");
  await expect(calendar).toContainText("Synthetic partner call");
  await shots(page, "week");
  // Events and tasks have their own colours.
  const tint = (kind: string) => calendar.locator(`[data-kind="${kind}"]`).first().evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(await tint("event")).not.toBe(await tint("task"));

  await calendar.getByRole("button", { name: "New" }).click();
  await expect(page.getByRole("menuitem", { name: "Task" })).toHaveAttribute("href", `${root}/crm/tasks?create=task`);
  await page.keyboard.press("Escape");
  await calendar.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Connect your calendar" }).click();
  await expect(page).toHaveURL(/connect=1/);
  await expect(page.locator("[data-ministry-calendar]")).toHaveCount(0);

  // A row of the day list opens the event.
  await page.goto(`${root}/calendar?date=${day}`);
  await calendar.locator("section[aria-labelledby=ministry-day]").getByRole("link", { name: /Synthetic Sunday gathering/ }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventUrl.split("/").pop()}$`));

  // An event of several days is listed on a day in its middle.
  const long = new Date(soon.getTime() + 3 * 86_400_000), longUrl = `${api}/events/${randomUUID()}`;
  expect((await page.request.put(longUrl, { headers, data: { version: 0, title: "Synthetic three day conference", description: "", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null,
    startsAt: long.toISOString(), endsAt: new Date(long.getTime() + 2 * 86_400_000).toISOString() } })).ok()).toBe(true);
  await page.goto(`${root}/calendar?date=${new Date(long.getTime() + 86_400_000).toISOString().slice(0, 10)}`);
  await expect(calendar.locator("section[aria-labelledby=ministry-day]")).toContainText("Synthetic three day conference");

  // A task late in the evening stays on its own day, although it is drawn with an hour.
  const late = new Date(soon.getTime() + 9 * 86_400_000);
  for (const [title, minutes] of [["Synthetic eleven at night", 0], ["Synthetic half past eleven", 30]] as const) {
    const at = new Date(late); at.setUTCHours(23, minutes, 0, 0);
    expect((await page.request.post(`${api}/crm/tasks`, { headers, data: { title, assigneeUserId: userId, dueAt: at.toISOString() } })).status()).toBe(201);
  }
  await page.goto(`${root}/calendar?date=${late.toISOString().slice(0, 10)}`);
  for (const title of ["Synthetic eleven at night", "Synthetic half past eleven"]) await expect(calendar.locator("[data-slot=month-view]").getByText(title)).toHaveCount(1);
  await page.goto(`${root}/calendar?date=${new Date(late.getTime() + 86_400_000).toISOString().slice(0, 10)}`);
  await expect(calendar.locator("section[aria-labelledby=ministry-day]")).not.toContainText("Synthetic eleven at night");

  // Posts: every page of the planner is read; one that never ends says so.
  const post = (id: string, summary: string) => ({ id, draftId: randomUUID(), accountId: null, platform: "facebook", handle: "", status: "scheduled", at: soon.toISOString(), atKind: "scheduled", summary, format: "feed", media: false, errorClass: null, editable: false, approval: "none", pausedReason: null });
  let endless = false;
  await page.route("**/social/planner?**", (route) => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    const items = cursor ? [post("00000000-0000-4000-8000-000000000002", "Second page post")] : [post("00000000-0000-4000-8000-000000000001", "First page post")];
    return route.fulfill({ json: { days: { [day]: items }, weeks: {}, timezone: "UTC", nextCursor: cursor && !endless ? null : "more" } });
  });
  await page.goto(`${root}/calendar?date=${day}`);
  const list = calendar.locator("section[aria-labelledby=ministry-day]");
  await expect(list).toContainText("First page post");
  await expect(list).toContainText("Second page post");
  await expect(calendar.locator("[data-calendar-truncated]")).toHaveCount(0);
  endless = true;
  await page.reload();
  await expect(calendar.locator("[data-calendar-truncated]")).toHaveText("Not everything is shown.");
  await page.unroute("**/social/planner?**");

  // The phone keeps its own list and never draws the wide calendar.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/calendar`);
  await expect(page.locator("[data-home-calendar-phone]")).toBeVisible();
  await expect(page.locator("[data-ministry-calendar]")).toBeHidden();
});
