import { mkdir, readFile } from "node:fs/promises";
import { unifiedNavOn } from "./helpers/unified-nav";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";

// Phone batch 2, area 1 (M6 Ministry on phones, founder approval 10 Dec 2026): Events, Campaigns, the rest of Volunteers and the Ministry page preview at
// 360 and 390 (phone list header order, chips, full-screen detail, More menus, 44px targets, no sideways scroll, axe, light and dark), and 1440 where the
// desktop screens stay as they were. Synthetic data only (@example.invalid). Screenshots go to M6_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.M6_SHOTS ?? "test-results/m6-shots";
const day = 86_400_000, hour = 3_600_000;
const mail = () => `m6-${randomUUID()}@example.invalid`;

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean) {
  // The dev server's issues badge means a React warning or error on the page.
  expect.soft(await page.locator("nextjs-portal").evaluateAll((portals) => portals.map((portal) => portal.shadowRoot?.textContent ?? "").filter((text) => /Issue/.test(text))), `${name} dev issues`).toEqual([]);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function phoneOf(browser: Browser, owner: Page, width = 390) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}
async function member(browser: Browser, owner: Page, tenant: string, name: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page, mail());
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
  return page;
}

test("M6 on phones: events, campaigns, volunteers and the ministry page preview; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 80)}`));
  await signIn(page, mail());
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, now = Date.now();
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const event = async (title: string, start: number, publish: boolean) => {
    const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`;
    expect((await page.request.put(url, { headers: { origin }, data: { version: 0, title, description: "", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null,
      startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * hour).toISOString() } })).ok()).toBe(true);
    if (publish) expect((await page.request.patch(url, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);
    return id;
  };
  try {
    // Events: only a past event at first, so the upcoming list is Eden 24 (calendar cards, then the past events).
    const pastId = await event("Harvest supper", now + 2 * day, true);
    await admin.query("update events set starts_at = now() - interval '9 days', ends_at = now() - interval '9 days' + interval '2 hours' where id = $1", [pastId]);
    const phone = await phoneOf(browser, page);
    await phone.goto(`${root}/events`);
    // The unified phone's All shows the past event as a row; the earlier menu shows Upcoming, empty, with the past under it.
    if (unifiedNavOn) await expect(phone.locator('[data-events-phone-rows] [data-event-row="Harvest supper"]')).toBeVisible();
    else {
      await expect(phone.locator("[data-events-phone-empty]")).toContainText("No events coming up");
      await expect(phone.locator("[data-events-phone-empty]")).toContainText("Harvest supper");
    }
    await audit(phone, "events-390-empty", true);

    await event("Sunday gathering", now + 3 * day, true);
    await event("Youth night", now + 5 * day, false);
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/events`);
      await expect(phone.locator("main").getByText("Sunday gathering")).toBeVisible();
      expect(await phoneListOrderProblems(phone), `events ${width} header order`).toEqual([]);
      await expect(phone.locator("[data-phone-count]")).toHaveText(unifiedNavOn ? "3 events" : "2 events");
      await expect(phone.getByRole("navigation", { name: "Event view" })).toBeHidden();
      await audit(phone, `events-${width}-list`, true);
    }
    await phone.getByRole("searchbox", { name: "Search events" }).fill("youth");
    await expect(phone.locator("[data-phone-count]")).toHaveText("1 event");
    await phone.getByRole("searchbox", { name: "Search events" }).fill("");
    // The unified phone keeps All / Recent as chips and the filters in •••.
    const pick = async (name: string) => {
      if (!unifiedNavOn) { await phone.getByRole("navigation", { name: "Show events" }).getByRole("link", { name }).click(); return; }
      await phone.locator("[data-phone-more]:visible").click(); await phone.getByRole("dialog").getByRole("link", { name }).click();
      await expect(phone.getByRole("dialog")).toBeHidden();
    };
    await pick("Drafts");
    await expect(phone).toHaveURL(/filter=drafts/);
    await expect(phone.locator("main").getByText("Youth night")).toBeVisible();
    await expect(phone.locator("main").getByText("Sunday gathering")).toHaveCount(0);
    await pick("Past");
    await expect(phone).toHaveURL(/filter=past/);
    await expect(phone.locator("main").getByText("Harvest supper")).toBeVisible();
    await expect(phone.locator("[data-phone-count]")).toHaveText("1 event");
    await audit(phone, "events-390-past", true);
    await phone.locator(unifiedNavOn ? "[data-phone-more]:visible" : "[data-events-more]").click();
    await expect(phone.getByRole(unifiedNavOn ? "link" : "menuitem", { name: "Month" })).toBeVisible();
    await phone.screenshot({ path: `${dir}/events-390-more.png` });
    await phone.getByRole(unifiedNavOn ? "link" : "menuitem", { name: "Month" }).click();
    await expect(phone).toHaveURL(/view=calendar/);

    // Event detail: the top bar's More (Attendees, Cancel event), the title and rows, Publish at the bottom; no breadcrumb.
    await phone.goto(`${root}/events?filter=drafts`);
    // The unified phone swaps in its rows once hydrated; a click before that would land on the list being replaced.
    if (unifiedNavOn) await expect(phone.locator("[data-events-phone-rows]")).toBeVisible();
    await phone.locator("main").getByRole("link", { name: /Youth night/ }).click();
    await expect(phone).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
    await expect(phone.locator("[data-event-primary]").filter({ visible: true })).toHaveText("Publish");
    await expect(phone.locator("main [data-slot=breadcrumb]")).toBeHidden();
    await phone.getByRole("button", { name: "Event actions" }).click();
    await expect(phone.getByRole("menuitem", { name: "Attendees" })).toBeVisible();
    await expect(phone.getByRole("menuitem", { name: "Cancel event" })).toBeVisible();
    await phone.screenshot({ path: `${dir}/event-390-menu.png` });
    await phone.keyboard.press("Escape");
    await audit(phone, "event-390-detail", true);
    await phone.locator("[data-event-primary]").filter({ visible: true }).click();
    await expect(phone.locator("[data-event-team]").getByText("Published")).toBeVisible();

    // Campaigns: cards with status and end date; More holds Drafts; each card shows its checklist progress bar from the list read.
    const campaignsApi = `/api${root}/campaigns`;
    for (const [name, type] of [["Autumn Welcome", "conference"], ["City outreach", "local_outreach"]] as const)
      expect((await page.request.post(campaignsApi, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name, type } })).status()).toBe(201);
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/campaigns`);
      await expect(phone.locator('[data-campaign-card="Autumn Welcome"]')).toBeVisible();
      expect(await phoneListOrderProblems(phone), `campaigns ${width} header order`).toEqual([]);
      await expect(phone.locator("[data-phone-count]")).toHaveText("2 projects");
      for (const name of ["Autumn Welcome", "City outreach"]) await expect(phone.locator(`[data-campaign-card="${name}"]`)).toContainText(/ · /);
      await audit(phone, `campaigns-${width}`, true);
    }
    await phone.getByRole("searchbox", { name: "Search projects…" }).fill("city");
    await expect(phone.locator("[data-campaign-card]")).toHaveCount(1);
    await phone.getByRole("searchbox", { name: "Search projects…" }).fill("");
    await phone.getByRole("navigation", { name: "Show projects" }).getByRole("button", { name: "Active" }).click();
    await expect(phone.locator("[data-campaign-card]")).toHaveCount(0);
    await phone.getByRole("navigation", { name: "Show projects" }).getByRole("button", { name: "All" }).click();
    await phone.locator(unifiedNavOn ? "[data-phone-more]:visible" : "[data-campaigns-more]").click();
    await expect(phone.getByRole(unifiedNavOn ? "link" : "menuitem", { name: "Drafts" })).toBeVisible();
    await phone.keyboard.press("Escape");
    await phone.locator('[data-campaign-card="Autumn Welcome"] a').click();
    await expect(phone).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
    await expect(phone.getByRole("link", { name: "Back to projects" })).toBeHidden();
    await expect(phone.locator("[data-phone-back]")).toBeVisible();
    await audit(phone, "campaign-390-detail", true);

    // Volunteers: a team with an upcoming shift, the Next serving row in the full-screen team detail; a member's can't-serve request as a phone card.
    // The shift starts 30 minutes from now, whatever the time of day ("can't serve" refuses a shift that has started; a fixed clock time broke late runs).
    const api = `/api/workspaces/${tenant}/volunteers`;
    const shiftStart = new Date(Date.now() + 30 * 60_000), shiftEnd = new Date(shiftStart.getTime() + 20 * 60_000);
    const ana = await member(browser, page, tenant, "Ana Pop");
    const roleId = (await (await page.request.post(api, { headers: { origin }, data: { action: "role", name: "Welcome team" } })).json()).id as string;
    const slotId = (await (await page.request.post(api, { headers: { origin }, data: { action: "slot", roleId, title: "Evening welcome", needed: 2, open: true,
      startsAt: shiftStart.toISOString(), endsAt: shiftEnd.toISOString() } })).json()).id as string;
    // Only a leader assigns (founder, 22 Dec 2026).
    const anaId = (await (await ana.request.get("/api/auth/get-session")).json()).user.id as string;
    expect((await page.request.post(api, { headers: { origin }, data: { action: "assign", slotId, userId: anaId } })).ok()).toBe(true);
    expect((await ana.request.post(api, { headers: { origin }, data: { action: "decline", slotId } })).ok()).toBe(true);
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/volunteers?tab=teams`);
    await phone.locator('[data-team-row="Welcome team"]').click();
    const team = phone.locator("[data-team-sheet]");
    await expect(team.locator("[data-team-next]")).toContainText("Next serving");
    expect((await team.boundingBox())!.width).toBeGreaterThanOrEqual(389);
    await audit(phone, "volunteers-390-team", true);
    await phone.getByRole("button", { name: "Back" }).click();
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/volunteers?tab=requests`);
      await expect(phone.locator("[data-requests] [data-slot=data-table-card]").first()).toContainText("Ana Pop");
      await expect(phone.locator("[data-requests]").getByRole("navigation", { name: "Request status" })).toBeVisible();
      await audit(phone, `volunteers-${width}-requests`, true);
    }

    // The old Ministry page address opens "Your page" (the earlier editor's phone preview is in ministry-page.spec.ts, where that editor still is).
    await phone.goto(`${root}/church-profile`);
    await expect(phone).toHaveURL(`${root}/link-in-bio`);
    await phone.context().close();

    // Desktop (1440) keeps its screens: the event view switcher and New event, the campaign list with Drafts and New campaign, no phone lists.
    await page.goto(`${root}/events`);
    await expect(page.getByRole("navigation", { name: "Event view" })).toBeVisible();
    await expect(page.getByRole("link", { name: "New event" })).toBeVisible();
    // Desktop lists have the same search and filters as the phone.
    await expect(page.getByRole("searchbox", { name: "Search events" })).toBeVisible();
    await audit(page, "events-1440", false);
    await page.goto(`${root}/campaigns`);
    // The same filters as the phone, and rows or cards.
    const projects = page.locator("[data-campaigns-list]");
    // Projects still in planning are under Drafts now, not behind their own chip.
    await expect(projects.getByRole("navigation", { name: "Show projects" }).getByRole("link", { name: "Planning" })).toHaveCount(0);
    // On the computer Drafts is in Filters (founder, point 56.2).
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Drafts", exact: true }).click();
    await expect(page.locator('[data-planning-project="Autumn Welcome"]')).toBeVisible();
    await page.goBack();
    await expect(projects.locator('[data-campaign-row="Autumn Welcome"]')).toBeVisible();
    await projects.getByRole("radio", { name: "Cards" }).click();
    await expect(projects.locator('[data-campaign-card="Autumn Welcome"]')).toBeVisible();
    await expect(projects.locator("[data-campaign-row]")).toHaveCount(0);
    await audit(page, "campaigns-1440-cards", false);
    await projects.getByRole("radio", { name: "List" }).click();
    // The narrowest wide screen keeps every chip on one line; an empty Completed says what is empty.
    await page.setViewportSize({ width: 1024, height: 800 });
    const chipRow = projects.getByRole("navigation", { name: "Show projects" });
    const tops = await chipRow.locator("a, button").evaluateAll((chips) => chips.map((chip) => Math.round(chip.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await expect(chipRow.getByRole("link", { name: "Completed" })).toBeInViewport({ ratio: 1 });
    await audit(page, "campaigns-1024", false);
    await chipRow.getByRole("link", { name: "Completed" }).click();
    await expect(projects.getByText("No completed projects")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goBack();
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Drafts" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("link", { name: /Autumn Welcome/ })).toBeVisible();
    await audit(page, "campaigns-1440", false);
    await page.locator("main").getByRole("link", { name: /Autumn Welcome/ }).first().click();
    await expect(page.getByRole("link", { name: "Back to projects" })).toBeVisible();
    await page.goto(`${root}/volunteers?tab=requests`);
    await expect(page.getByRole("table")).toBeVisible();
    await audit(page, "volunteers-1440-requests", false);
  } finally {
    await admin.end();
  }
  expect(errors).toEqual([]);
});
