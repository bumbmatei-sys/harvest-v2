import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { CDPSession } from "@playwright/test";
import { expect as base, test, type Page } from "./helpers/test";
import { database, seedPlans as seed, signInHere } from "./helpers/reading-plans";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Bible > Plans, the new design (founder, 23 Dec 2026; docs/design/reading-plans.md). Synthetic data only; screenshots go to audit-shots/.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, hasTouch: true });
const dir = process.env.PLAN_SHOTS ?? "audit-shots";

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${mode} scrolls sideways`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}
async function wide(page: Page, name: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await settleForAxe(page);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} 1440 scrolls sideways`).toBe(true);
  await page.screenshot({ path: `${dir}/${name}-1440-light.png` });
  await page.setViewportSize({ width: 390, height: 844 });
}

/**
 * One finger swipe on the reader, then wait until the page rests. A fling can start well after the finger lifts on a busy machine, so this waits
 * for the page to have moved and then to have stopped (600 ms in one place); at an end of the pages, where nothing moves, three seconds.
 */
async function swipe(page: Page, cdp: CDPSession, dy: number) {
  const x = 150, from = dy < 0 ? 650 : 250, box = page.locator("[data-plan-scroller]");
  const start = await box.evaluate((node) => node.scrollTop);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + dy * step / 6 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await box.evaluate((node, begun) => new Promise<void>((done) => {
    let last = node.scrollTop, same = 0, waited = 0;
    const timer = window.setInterval(() => {
      waited += 100;
      same = node.scrollTop === last ? same + 1 : 0;
      last = node.scrollTop;
      if (same >= 6 && (Math.abs(last - begun) > 1 || waited >= 3000)) { window.clearInterval(timer); done(); }
    }, 100);
  }), start);
}
/** Swipes until the reader's title reads `title` and the page has stopped there. */
async function swipeTo(page: Page, cdp: CDPSession, dy: number, title: string) {
  const heading = page.locator("[data-plan-reader] header h1");
  for (let tries = 0; tries < 30 && await heading.textContent() !== title; tries += 1) await swipe(page, cdp, dy);
  await expect(heading).toHaveText(title);
}

test("reading plans: find, save, start, read a day, settings and stop", async ({ page, browser }) => {
  test.setTimeout(420_000);
  test.skip(browser.browserType().name() !== "chromium", "Its finger swipes go through Chromium's touch protocol, which only Chromium has.");
  await mkdir(dir, { recursive: true });
  const mark = randomUUID().slice(0, 4), ids = await seed(mark), title = `Peace in the storm ${mark}`, planId = ids["Peace in the storm"];

  // A visitor finds a plan and can read a sample; saving and starting ask them to sign in.
  await page.goto("/bible/plans");
  await expect(page.getByRole("heading", { name: "Plans", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Find plans" })).toHaveAttribute("aria-selected", "true");
  await audit(page, "plans-find");
  await wide(page, "plans-find");
  await page.getByRole("button", { name: "Search plans" }).click();
  await page.getByRole("searchbox", { name: "Search plans" }).fill(title);
  await page.getByRole("link", { name: title }).first().click();
  await expect(page).toHaveURL(new RegExp(`/bible/plans/${planId}$`));
  await expect(page.getByRole("link", { name: "Start" }).last()).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(`/bible/plans/${planId}/start`)}`);
  await audit(page, "plan-page");
  await wide(page, "plan-page");
  await page.getByRole("link", { name: "Sample" }).click();
  await expect(page.locator("[data-plan-reader] header")).toContainText("Sample");
  await expect(page.locator("[data-plan-part=done]")).toHaveCount(0);

  const email = `plans-${randomUUID()}@example.test`;
  await page.goto(`/bible/plans/${planId}`);
  await page.getByRole("link", { name: "Start" }).last().click();
  await signInHere(page, email);
  await expect(page).toHaveURL(new RegExp(`/bible/plans/${planId}/start$`));
  await expect(page.getByRole("button", { name: /Start date Today/ })).toBeVisible();
  await audit(page, "plan-start");
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page).toHaveURL(new RegExp(`/bible/plans/${planId}/overview$`));
  await expect(page.getByText("Day 1 of 3")).toBeVisible();
  await expect(page.getByText("On track")).toBeVisible();
  await audit(page, "plan-overview");
  await wide(page, "plan-overview");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Plan options" }).click();
  const menu = page.getByRole("dialog", { name: "Plan options" });
  await expect(menu).toBeVisible();
  const box_ = (await menu.boundingBox())!;
  expect(box_.width).toBeLessThan(600);
  expect(box_.y + box_.height).toBeLessThan(880);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });

  // A passage that cannot be loaded says so, and is not ticked by being on screen.
  const readParts = () => database(async (admin) => JSON.stringify((await admin.query("select parts from personal_reading_plans where plan_id = $1", [planId])).rows[0].parts));
  await page.route("**/api/bible/chapter?*", (route) => route.abort());
  await page.goto(`/bible/plans/${planId}/read?day=1&part=PSA.117.1-2`);
  await expect(page.locator("[data-plan-reader] header h1")).toHaveText("Psalm 117:1–2");
  await expect(page.locator('[data-plan-part="PSA.117.1-2"]').getByText("Couldn’t load this passage")).toBeVisible();
  await expect(page.locator('[data-plan-part="PSA.117.1-2"]')).toHaveAttribute("data-ready", "false");
  await page.waitForTimeout(500);
  expect(await readParts()).not.toContain("PSA");
  await page.unroute("**/api/bible/chapter?*");
  await page.locator('[data-plan-part="PSA.117.1-2"]').getByRole("button", { name: "Try again" }).click();
  await expect(page.locator('[data-plan-part="PSA.117.1-2"]')).toContainText("O praise the LORD");
  // Read to its end, it is ticked as any other.
  await page.locator('[data-plan-part="PSA.117.1-2"]').evaluate((part) => part.parentElement!.scrollTo({ top: (part as HTMLElement).offsetTop }));
  await expect.poll(readParts).toContain("PSA.117.1-2");
  await database((admin) => admin.query("update personal_reading_plans set parts = '{}', done_days = '{}' where plan_id = $1", [planId]));
  await page.goto(`/bible/plans/${planId}/overview`);

  // Reading: the devotional to its end, on through both passages to Day complete, and back again, with real touch swipes.
  await page.getByRole("link", { name: "Start reading" }).click();
  const heading = page.locator("[data-plan-reader] header h1"), count = page.locator("[data-plan-part-count]");
  await expect(heading).toHaveText("Devotional");
  await expect(count).toHaveText("1 of 3");
  await expect(page.locator("[data-plan-part]").nth(1)).toHaveAttribute("data-ready", "true");
  await audit(page, "plan-reading", "[data-plan-reader]");
  await wide(page, "plan-reading");
  const cdp = await page.context().newCDPSession(page), box = page.locator("[data-plan-scroller]");
  // One swipe inside a long text moves through it and neither jumps on nor sticks.
  await box.evaluate((node) => node.scrollTo({ top: 0 }));
  await swipe(page, cdp, -300);
  expect(await box.evaluate((node) => node.scrollTop)).toBeGreaterThan(50);
  await expect(heading).toHaveText("Devotional");
  await swipeTo(page, cdp, -500, "Psalm 117:1–2");
  await expect(count).toHaveText("2 of 3");
  await audit(page, "plan-reading-passage", "[data-plan-reader]");
  await swipeTo(page, cdp, -500, "Psalm 100");
  await expect(count).toHaveText("3 of 3");
  await swipeTo(page, cdp, -500, "Day 1 complete");
  await expect(page.locator("[data-plan-day-done]")).toContainText("Day 1 complete");
  await audit(page, "plan-day-done", "[data-plan-reader]");
  await swipeTo(page, cdp, 500, "Psalm 100");
  await swipeTo(page, cdp, 500, "Devotional");
  await expect(count).toHaveText("1 of 3");
  // A slow drag let go between two parts settles on one of them; inside the long text it stays where it was left.
  const slow = async (top: number, dy: number) => {
    await box.evaluate((node, at) => node.scrollTo({ top: at }), top);
    await page.waitForTimeout(600);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 150, y: 600 }] });
    for (let step = 1; step <= 12; step++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150, y: 600 + dy * step / 12 }] }); await page.waitForTimeout(40); }
    for (let hold = 0; hold < 4; hold++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150, y: 600 + dy }] }); await page.waitForTimeout(60); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(1200);
    return box.evaluate((node) => node.scrollTop);
  };
  const end = await box.evaluate((node) => (node.querySelector("[data-plan-part]") as HTMLElement).offsetHeight - node.clientHeight);
  const next = await box.evaluate((node) => (node.querySelectorAll("[data-plan-part]")[1] as HTMLElement).offsetTop);
  for (const dy of [-200, -450]) {
    const rest = await slow(end, dy);
    expect(Math.min(Math.abs(rest - end), Math.abs(rest - next))).toBeLessThanOrEqual(2);
  }
  const inside = await slow(600, -150);
  expect(inside).toBeGreaterThan(650);
  expect(inside).toBeLessThan(end);
  await box.evaluate((node) => node.scrollTo({ top: 0 }));

  // Continuous scrolling off: no snapping, one part at a time with Previous and Next.
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Text settings" }).click();
  await page.getByRole("switch", { name: "Continuous scrolling" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-plan-part]")).toHaveCount(1);
  await page.getByRole("button", { name: "Next part" }).click();
  await expect(heading).toHaveText("Psalm 117:1–2");
  await page.getByRole("button", { name: "Previous part" }).click();
  await expect(heading).toHaveText("Devotional");
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Text settings" }).click();
  await page.getByRole("switch", { name: "Continuous scrolling" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-plan-part]")).toHaveCount(4);

  // Without swiping: the dots and the keyboard.
  await page.getByRole("button", { name: "Go to part 2" }).press("Enter");
  await expect(heading).toHaveText("Psalm 117:1–2");
  await box.focus();
  await page.keyboard.press("PageDown");
  await expect(heading).not.toHaveText("Devotional");

  // The next day, and the overview shows day 1 ticked; a part can be unticked there.
  await page.goto(`/bible/plans/${planId}/overview`);
  await expect(page.getByText("Day 2 of 3")).toBeVisible();
  await page.getByRole("button", { name: /^Day 1, / }).click();
  await page.getByRole("button", { name: "Mark Psalm 100 unread" }).click();
  await expect(page.getByRole("button", { name: "Mark Psalm 100 read" })).toBeVisible();
  await page.getByRole("button", { name: "Mark Psalm 100 read" }).click();

  // Catching up moves the dates so the first unread day is today.
  await database((admin) => admin.query("update personal_reading_plans set start_date = current_date - 9 where plan_id = $1", [planId]));
  await page.reload();
  await page.getByRole("button", { name: "Catch up" }).click();
  await expect(page.getByText("On track")).toBeVisible();

  // My plans, then settings from the ••• : a reminder due now shows in the bell.
  await page.goto("/bible/plans?view=mine");
  await expect(page.locator(`[data-plan-running="${planId}"]`).filter({ visible: true })).toContainText("Day 2 of 3");
  await audit(page, "plans-mine");
  await page.locator(`[data-plan-running="${planId}"]`).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Plan settings" }).click();
  await expect(page.getByText("Private")).toBeVisible();
  // The time is changed while turning the reminder on is still being saved: the later choice must be the one kept.
  let held = false, saved = 0;
  page.on("response", (response) => { if (response.request().method() === "PATCH" && response.url().includes("/api/account/reading-plans/")) saved += 1; });
  await page.route("**/api/account/reading-plans/*", async (route) => {
    if (!held && route.request().method() === "PATCH") { held = true; await new Promise((done) => setTimeout(done, 2_000)); }
    await route.continue();
  });
  await page.getByRole("switch", { name: "Reminder" }).click();
  await page.getByLabel("Reminder time").fill("00:00");
  await page.getByLabel("Reminder time").blur();
  await expect.poll(() => saved).toBe(2);
  // Typed again while a save is running and left without a blur: the later time is the one kept.
  held = false;
  const running = page.waitForRequest((request) => request.method() === "PATCH" && request.url().includes("/api/account/reading-plans/") && Boolean(request.postData()?.includes("07:30")));
  await page.getByLabel("Reminder time").fill("07:30");
  await page.getByLabel("Reminder time").blur();
  await running;
  await page.getByLabel("Reminder time").fill("00:00");
  await expect.poll(() => saved).toBe(4);
  await expect.poll(() => database(async (admin) => (await admin.query("select to_char(reminder_at, 'HH24:MI') as at from personal_reading_plans where plan_id = $1", [planId])).rows[0]?.at)).toBe("00:00");
  await audit(page, "plan-settings");
  await page.goto("/account/notifications");
  await expect(page.locator("[data-plan-reminders]")).toContainText(title);

  // Another person sees none of it.
  const other = await browser.newContext(), second = await other.newPage();
  await second.goto(`/sign-in?next=${encodeURIComponent("/bible/plans")}`);
  await signInHere(second, `plans-${randomUUID()}@example.test`);
  await expect(second).toHaveURL(/\/bible\/plans$/);
  await second.getByRole("tab", { name: "My plans" }).click();
  await expect(second.getByText("No plans yet")).toBeVisible();
  await second.goto(`/bible/plans/${planId}/overview`);
  await expect(second).toHaveURL(new RegExp(`/bible/plans/${planId}$`));
  expect((await second.request.patch(`/api/account/reading-plans/${planId}`, { data: { stars: 5 }, headers: { Origin: new URL(second.url()).origin } })).status()).toBe(404);
  await other.close();

  // Saved: kept from the plan page, then listed.
  await page.goto(`/bible/plans/${ids["First steps"]}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();
  await page.goto("/bible/plans?view=saved");
  await expect(page.getByRole("link", { name: `First steps ${mark}` })).toBeVisible();
  await audit(page, "plans-saved");

  // Finishing the plan: the last day offers stars, and it moves to Completed.
  // The answer to each day's first save arrives last: a finished day must stay finished.
  let late = false;
  await page.route("**/api/account/reading-plans/*", async (route) => {
    if (late || route.request().method() !== "PATCH") return route.fallback();
    late = true;
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 2_000));
    await route.fulfill({ response });
  });
  for (const day of [2, 3]) {
    late = false;
    const before = saved;
    await page.goto(`/bible/plans/${planId}/read?day=${day}`);
    await expect(page.locator("[data-plan-part]").nth(2)).toHaveAttribute("data-ready", "true");
    await page.locator("[data-plan-scroller]").focus();
    // Each press waits for the reader to arrive: a second press while it is still moving aims at the same part again.
    for (let part = 1; part <= 3; part += 1) {
      await page.getByRole("button", { name: "Next part" }).press("Enter");
      if (part < 3) await expect(page.locator("[data-plan-part-count]")).toHaveText(`${part + 1} of 3`);
    }
    await expect.poll(() => saved - before).toBe(3);
    await expect(page.locator("[data-plan-day-done]")).toContainText(day === 3 ? "Plan complete" : "Day 2 complete");
  }
  await page.getByRole("radio", { name: "4 stars" }).click();
  await expect(page.getByRole("radio", { name: "4 stars" })).toHaveAttribute("aria-checked", "true");
  await page.goto("/bible/plans?view=completed");
  await expect(page.getByRole("img", { name: "4 of 5 stars" })).toBeVisible();
  await audit(page, "plans-completed");

  // Harvest withdraws the plan: the reader keeps their progress and is told.
  await database((admin) => admin.query("update reading_plans set published = null, status = 'suspended' where id = $1", [planId]));
  await page.goto(`/bible/plans/${planId}/overview`);
  await expect(page.getByText("This plan is no longer available")).toBeVisible();
  await page.goto("/bible/plans");
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);

  // Stopping removes it.
  await page.goto(`/bible/plans/${planId}/overview`);
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Stop this plan" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Stop this plan" }).click();
  await expect(page).toHaveURL(/\/bible\/plans$/);
  expect(await database(async (admin) => (await admin.query("select count(*)::int as n from personal_reading_plans where plan_id = $1", [planId])).rows[0].n)).toBe(0);
});
