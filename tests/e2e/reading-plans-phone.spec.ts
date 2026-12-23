import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { CDPSession } from "@playwright/test";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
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

/** Signs in on the sign-in page itself, so the return path it was opened with is the one used. */
async function signInHere(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).find((mail) => mail.to === email)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  await page.locator('input[autocomplete="one-time-code"]').fill(code);
}

async function database<T>(run: (admin: Client) => Promise<T>) {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { return await run(admin); } finally { await admin.end(); }
}

/** Long enough to need scrolling, so the reader's stops can be tested. */
const long = Array.from({ length: 14 }, (_, index) => `Synthetic paragraph ${index + 1}. Words written for a test, long enough to fill a few lines of the reading column, so that the devotional is taller than the screen and has to be scrolled to its end.`).join("\n\n");
const made = [
  ["Walking with John", ["faith", "love"], ["JHN"], 7], ["Peace in the storm", ["peace", "anxiety"], ["PSA", "MAT"], 3], ["Hope for tired hearts", ["hope", "depression"], ["ROM", "PSA"], 10],
  ["When anger rises", ["anger", "forgiveness"], ["EPH", "JAS"], 4], ["Healing, slowly", ["healing", "grief"], ["PSA", "ISA"], 14], ["Love that stays", ["love", "marriage", "relationships"], ["1CO", "JHN"], 6],
  ["Praying again", ["prayer"], ["MAT", "PHP"], 5], ["Made on purpose", ["purpose", "salvation"], ["EPH", "ROM"], 8], ["At home with Proverbs", ["family", "relationships"], ["PRO"], 31],
  ["Psalms for the night", ["anxiety", "hope"], ["PSA"], 7], ["The Sermon on the Mount", ["faith"], ["MAT"], 9], ["First steps", ["salvation", "faith"], ["JHN", "ROM"], 3],
] as const;

/** Approved plans of a synthetic ministry, written directly: review has its own integration tests. */
async function seed(mark: string) {
  return database(async (admin) => {
    const tenant = randomUUID(), ids: Record<string, string> = {};
    await admin.query("insert into users (id, name, email) values ($1, 'Synthetic Author', $2)", [tenant, `${tenant}@example.test`]);
    await admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic Fellowship', $2)", [tenant, tenant]);
    for (const [at, [name, topics, books, days]] of made.entries()) {
      const plan = JSON.stringify({ title: `${name} ${mark}`, description: "A short, synthetic plan to read a little each day. Each day has a few verses and some words about them, so you can sit with them before the day gets busy.", topics, cover: null,
        days: Array.from({ length: days }, (_, day) => ({ devotional: { title: "Begin where you are", text: day === 0 ? long : "Synthetic devotional words." },
          passages: [{ book: books[day % books.length], chapter: books[day % books.length] === "PSA" ? 117 : 1, verse: 1, endVerse: 2 }, { book: "PSA", chapter: 100 }] })) });
      ids[name] = (await admin.query("insert into reading_plans (tenant_id, draft, published, status, published_at) values ($1, $2, $2, 'approved', now() - make_interval(secs => $3)) returning id", [tenant, plan, at])).rows[0].id;
    }
    return ids;
  });
}

/** One finger swipe on the reader, then wait until it has stopped moving. */
async function swipe(page: Page, cdp: CDPSession, dy: number) {
  const x = 150, from = dy < 0 ? 650 : 250;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + dy * step / 6 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.locator("[data-plan-scroller]").evaluate((box) => new Promise<void>((done) => {
    let timer = window.setTimeout(finish, 500);
    function moved() { window.clearTimeout(timer); timer = window.setTimeout(finish, 500); }
    function finish() { box.removeEventListener("scroll", moved); done(); }
    box.addEventListener("scroll", moved);
  }));
}
/** Swipes until the reader's title reads `title` and the page has stopped there. */
async function swipeTo(page: Page, cdp: CDPSession, dy: number, title: string) {
  const heading = page.locator("[data-plan-reader] header h1");
  for (let tries = 0; tries < 30 && await heading.textContent() !== title; tries += 1) await swipe(page, cdp, dy);
  await expect(heading).toHaveText(title);
}

test("reading plans: find, save, start, read a day, settings and stop", async ({ page, browser }) => {
  test.setTimeout(420_000);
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
  await expect(page.locator(`[data-plan-running="${planId}"]`)).toContainText("Day 2 of 3");
  await audit(page, "plans-mine");
  await page.locator(`[data-plan-running="${planId}"]`).click();
  await page.getByRole("button", { name: "Plan options" }).click();
  await page.getByRole("button", { name: "Plan settings" }).click();
  await expect(page.getByText("Private")).toBeVisible();
  await page.getByRole("switch", { name: "Reminder" }).click();
  await page.getByLabel("Reminder time").fill("00:00");
  await page.getByLabel("Reminder time").blur();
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
  for (const day of [2, 3]) {
    await page.goto(`/bible/plans/${planId}/read?day=${day}`);
    await expect(page.locator("[data-plan-part]").nth(2)).toHaveAttribute("data-ready", "true");
    await page.locator("[data-plan-scroller]").focus();
    for (let part = 1; part <= 3; part += 1) await page.getByRole("button", { name: "Next part" }).press("Enter");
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
