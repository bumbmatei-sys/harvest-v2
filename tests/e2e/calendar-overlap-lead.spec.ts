import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { expect, test, type Locator, type Page } from "./helpers/test";

const day = "2035-04-02"; // Monday, so the phone agenda opens on the fixture day.
const at = (hour: string) => `${day}T${hour}:00.000Z`;

async function expectLeadTitle(chip: Locator, title: string) {
  await expect(chip.locator("..").getByTestId("overlap-more")).toBeVisible();
  // The title line itself: a card also names its kind for screen readers, which can be the same word.
  const text = chip.locator("span.truncate, span.line-clamp-2").filter({ hasText: new RegExp(`^${title}$`) });
  await expect(text).toBeInViewport();
  // A screen-reader-only span can still satisfy Playwright's visibility check.
  expect((await text.boundingBox())?.width).toBeGreaterThanOrEqual(20);
  expect((await text.boundingBox())?.height).toBeGreaterThanOrEqual(14);
}

async function audit(page: Page) {
  await settleForAxe(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
}

test.use({ timezoneId: "UTC" });

test("overlapping calendar titles in Planner and Events at desktop and phone widths", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, `calendar-${randomUUID()}@example.invalid`);
  const workspace = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Calendar fixtures", audience: "church" } });
  expect(workspace.ok()).toBe(true);
  const { tenantId } = await workspace.json();
  const api = `/api/workspaces/${tenantId}`;
  const base = `/workspaces/${tenantId}`;
  const eventId = randomUUID();
  for (const [id, title, start] of [[eventId, "Walk", "09:00"], [randomUUID(), "Music practice", "09:30"]]) {
    const saved = await page.request.put(`${api}/events/${id}`, { headers: { origin }, data: {
      version: 0, title, description: "", timeZone: "UTC", startsAt: at(start), endsAt: at("10:00"),
      capacity: null, reminderMinutes: null, joinUrl: null,
    } });
    expect(saved.ok()).toBe(true);
    const published = await page.request.patch(`${api}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } });
    expect(published.ok()).toBe(true);
  }

  const posts = [
    { id: "post-lead", at: at("09:00"), summary: "Post" },
    { id: "post-overlap", at: at("09:15"), summary: "Post companion" },
    { id: "article-overlap", at: at("11:15"), summary: "Article companion" },
    { id: "copy-overlap", at: at("13:15"), summary: "Copy companion" },
  ].map((post) => ({ ...post, platform: "instagram", status: "scheduled", displayTimezone: "UTC" }));
  await page.route(`**${api}/social/connections`, (route) => route.fulfill({ json: { connections: [] } }));
  await page.route(`**${api}/social/schedules`, (route) => route.fulfill({ json: { schedules: [], defaultScheduleId: null } }));
  await page.route(`**${api}/social/drafts?*`, (route) => route.fulfill({ json: { drafts: [], nextCursor: null } }));
  await page.route(`**${api}/social/planner?*`, (route) => route.fulfill({ json: { days: { [day]: posts }, weeks: {}, timezone: "UTC", nextCursor: null } }));
  await page.route(`**${api}/blog/planner?*`, (route) => route.fulfill({ json: {
    articles: [{ id: "article-lead", title: "Article", status: "scheduled", at: at("11:00") }],
    destinations: [{ id: "copy-lead", postId: "article-lead", title: "Copy", platform: "wordpress", mode: "same_time", status: "scheduled_on_blog", at: at("13:00") }],
  } }));

  const week = page.locator('[data-slot="week-view"]');
  const chip = (id: string) => week.locator(`[data-post-id="${id}"]`);
  for (const width of [1280, 390]) for (const colorScheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });

    await test.step(`Planner at ${width}px in ${colorScheme}`, async () => {
      await page.goto(`${base}/social/planner?view=calendar&mode=week&week=${day}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
      const titles = [["post-lead", "Post"], ["article:article-lead", "Article"], ["blogcopy:copy-lead", "Copy"]];
      if (width === 390) {
        const agenda = page.getByTestId("day-agenda");
        for (const [, title] of titles) await expect(agenda.getByTestId("planner-card").locator("span.line-clamp-3").filter({ hasText: new RegExp(`^${title}$`) })).toBeVisible();
      } else {
        for (const [id, title] of titles) {
          await chip(id).scrollIntoViewIfNeeded();
          await expectLeadTitle(chip(id), title);
        }
      }
      await audit(page);
    });

    await test.step(`Events at ${width}px in ${colorScheme}`, async () => {
      await page.goto(`${base}/events?view=week&date=${day}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
      await chip(eventId).scrollIntoViewIfNeeded();
      await expectLeadTitle(chip(eventId), "Walk");
      await audit(page);
    });
  }
});
