import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { ministryOwnedBy } from "./helpers/ministry";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";
import { closePageMenu, phonePageEntry, unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M7: the phone Publish, Scheduled, Analytics and Inbox pages as the founder's harvest-mobile prototype, at 390 x 844 in light and
// dark with the phone menu shell, against the real routes with the non-production fake provider and synthetic analytics rows. Desktop at 1440 keeps the existing screens.
// Synthetic data and the local test database only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", timezoneId: "UTC" });
const shots = process.env.PUBLISH2_SHOTS ?? "/tmp/phone-publish-shots";
const credential = "harvest-test-credential";
const day = 86_400_000;
const releaseAfter = releaseSocialConnectionsAfterEach();

/** Every visible control inside `scope` is at least 44px tall. */
async function tapTargets(scope: Locator, name: string) {
  for (const item of await scope.locator('button, a[href], input:not([type="file"]):not([aria-hidden="true"]), select, [role="menuitem"], [role="menuitemradio"]').all()) {
    if (!(await item.isVisible())) continue;
    // A switch's hit area is its label row (44px); the thumb itself is the kit's size.
    if ((await item.getAttribute("role")) === "switch") { const row = await item.locator("xpath=..").boundingBox(); if (row) expect(row.height, `${name}: switch row`).toBeGreaterThanOrEqual(43.5); continue; }
    // The filter chips are the reference's 31px pills; their tap area is the pill plus its ::after extension (`[data-unified-phone] [data-chip]::after`, 7px above and below), which must reach 44px.
    if ((await item.getAttribute("data-chip")) !== null) {
      const tap = await item.evaluate((el) => { const own = el.getBoundingClientRect().height, after = getComputedStyle(el, "::after"); return after.position === "absolute" && after.pointerEvents !== "none" ? own - parseFloat(after.top) - parseFloat(after.bottom) : own; });
      expect(tap, `${name}: chip tap area`).toBeGreaterThanOrEqual(43.5);
      continue;
    }
    const box = await item.boundingBox();
    if (box) expect(box.height, `${name}: ${await item.getAttribute("aria-label") ?? await item.innerText().catch(() => "")}`).toBeGreaterThanOrEqual(43.5);
  }
}
/** Axe, no sideways scroll, 44px targets in `scope`, and a full-page screenshot at 390. */
async function check(page: Page, name: string, scheme: string, scope: Locator) {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]'), `${name} ${scheme} still loading`).toHaveCount(0);
  await expect(page).toHaveTitle(/\S/);
  await settleForAxe(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${scheme} overflow`).toBe(true);
  await tapTargets(scope, `${name} ${scheme}`);
  // No stray focus ring in the evidence: blur the last-clicked control unless an open menu or pop-over holds the focus (blurring would close it).
  await page.mouse.move(-10, -10); // no leftover hover highlight
  await page.evaluate(() => { const active = document.activeElement as HTMLElement | null; if (active && !active.closest('[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]')) active.blur(); });
  await page.screenshot({ path: `${shots}/${name}-390-${scheme}.png`, fullPage: true, animations: "disabled" });
}
async function phone(page: Page, scheme: "light" | "dark") {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
}
async function workspace(page: Page, name: string) {
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name, audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  return tenant;
}
const link = async (page: Page, tenant: string, platform: string) => {
  const response = await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential, accountRef: `test-${platform}` } });
  expect(response.status()).toBe(201);
  return (await response.json()).connection.id as string;
};

/** The admin connection of the local test database (synthetic rows only). */
async function adminDb() {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  return admin;
}
/** The founder's phone layout: the phone menu shell (top bar with the section pills, page pills and tabs), as in harvest-mobile. */

// Screenshots are named after the founder's prototype screens they pair with (/home/user/mobile-audit/prototype/<name>.png).
test("phone Publish and Scheduled follow the prototype: start card, drafts, schedule box, Drafts row, Upcoming, Sent; desktop unchanged", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = await signIn(page);
  const tenant = await workspace(page, "Grace Community Church");
  const api = `/api/workspaces/${tenant}/social`, publishUrl = `/workspaces/${tenant}/social/publish`, url = `/workspaces/${tenant}/social/planner?view=queue`;
  const accounts = [await link(page, tenant, "twitter"), await link(page, tenant, "bluesky")];
  expect((await page.request.post(`${api}/schedules`, { headers: { origin }, data: { name: "Ministry schedule", timezone: "UTC", slots: [1, 3, 5].map((weekday) => ({ day: weekday, time: "09:00" })) } })).status()).toBe(201);

  // Publish with no drafts: the start card and the prototype's empty state.
  await phone(page, "light");
  await page.goto(publishUrl);
  const publish = page.getByTestId("phone-publish");
  await expect(publish).toBeVisible();
  await expect(page.getByRole("heading", { name: "Publish", level: 1 })).toHaveClass(/sr-only/);
  await expect(page.getByTestId("publish-drafts-empty")).toContainText("A fresh start");
  await check(page, "publish-no-drafts", "light", publish);

  // Four drafts through the real routes.
  const draft = async (content: string) => (await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, connectionIds: accounts } })).json()).draft as { id: string; version: number };
  const made: { id: string; version: number }[] = [];
  for (const content of ["Three ways to encourage your community this week.", "Prayer meeting notes, still a draft.", "Start your day with prayer and the Word. A fresh start can begin with one small step.", "Small acts of faithfulness make a difference. How can we serve someone today?"]) made.push(await draft(content));

  for (const scheme of ["light", "dark"] as const) {
    await phone(page, scheme);
    await page.goto(publishUrl);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    // The Social page pills in the prototype's order, Publish active; with the unified menu the Content section's title dropdown (Inbox, Scheduled, Analytics and Auto-DM are sections of their own).
    await closePageMenu(page);
    await expect(publish.getByTestId("publish-prompt")).toHaveText("What do you want to post?");
    await expect(publish.getByTestId("phone-schedule-menu")).toBeVisible();
    await expect(publish.getByTestId("publish-accounts").locator("[data-platform-logo]")).toHaveCount(2);
    await expect(publish.getByTestId("publish-new-post")).toHaveAttribute("href", `/workspaces/${tenant}/social/compose`);
    await expect(publish.getByRole("heading", { name: "Pick up a draft" })).toBeVisible();
    const cards = publish.getByTestId("draft-card");
    await expect(cards).toHaveCount(3);
    await expect(cards.first()).toContainText("Small acts of faithfulness");
    await expect(cards.first()).toContainText(/^Today · /);
    await expect(cards.first()).toContainText("Draft");
    await check(page, "ministry-publish-social-publish", scheme, publish);
    await publish.getByTestId("publish-see-all").click();
    await expect(cards).toHaveCount(4);
    await expect(publish.getByTestId("publish-see-all")).toHaveText(/Show less/);
    await check(page, "publish-all-drafts", scheme, publish);
  }
  // A draft card opens the composer; New post keeps the chosen schedule.
  await page.getByTestId("draft-card").first().getByTestId("post-card-open").click();
  await expect(page).toHaveURL(new RegExp(`/social/compose\\?draft=${made[3].id}`));
  await page.goto(publishUrl);
  await page.getByTestId("phone-schedule-menu").click();
  await page.getByRole("option", { name: "Ministry schedule" }).click();
  await expect(page.getByTestId("publish-new-post")).toHaveAttribute("href", /\/social\/compose\?schedule=/);

  // The prototype Scheduled queue layout runs only when unified phone nav is disabled; unified phone Social posts list is covered by r4-social.spec.ts.
  if (!unifiedNavOn) {
    // Scheduled with nothing upcoming and one sent post (synthetic row in the local test database): the prototype's empty card and Sent.
    const admin = await adminDb();
    const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
    await admin.query("begin"); await admin.query("set local session_replication_role = replica");
    await admin.query(`insert into social_posts (tenant_id,id,connection_id,status,content,idempotency_key,provider_post_ref,published_at,created_by,first_attempt_at,attempts)
      values ($1,$2,$3,'published','A new week to grow in faith and serve others.',$4,$5,now()-interval '2 days',$6,now()-interval '2 days',1)`, [tenant, randomUUID(), accounts[0], `phone-sent-${randomUUID()}`, `sent-${randomUUID()}`, owner]);
    await admin.query("commit");
    await admin.end();
    for (const scheme of ["light", "dark"] as const) {
      await phone(page, scheme);
      await page.goto(url);
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const queue = page.getByTestId("phone-queue");
      // Scheduled is Publish's Calendar section with the unified menu (the top row), the Social page pill before.
      await expect(page.getByRole("heading", { name: "Scheduled", level: 1 })).toHaveClass(/sr-only/);
      await expect(queue.getByTestId("draft-count")).toHaveText("4");
      await expect(queue.getByTestId("queue-empty")).toContainText("Your next post starts here");
      await expect(queue.getByTestId("queue-empty").getByRole("link", { name: "Create a post" })).toBeVisible();
      await expect(queue.getByTestId("queue-empty").getByRole("button", { name: "Edit posting times" })).toBeVisible();
      await expect(queue.getByTestId("sent-item")).toHaveCount(1);
      await expect(queue.getByTestId("sent-item")).toContainText("Sent");
      await check(page, "ministry-publish-social-scheduled", scheme, queue);
    }

    // Two scheduled posts: Upcoming cards with the Scheduled tag, no day headings.
    for (const [index, days, hour] of [[0, 1, 10], [1, 3, 18]] as const) {
      const at = new Date(Date.now() + days * day); at.setUTCHours(hour, 0, 0, 0);
      const response = await page.request.patch(`${api}/drafts/${made[index].id}`, { headers: { origin }, data: { action: "schedule", version: made[index].version, target: { kind: "time", scheduledFor: at.toISOString(), timezone: "UTC" } } });
      expect(response.status(), await response.text()).toBe(200);
    }
    for (const scheme of ["light", "dark"] as const) {
      await phone(page, scheme);
      await page.goto(url);
      const queue = page.getByTestId("phone-queue");
      await expect(queue.getByTestId("queue-item")).toHaveCount(2);
      await expect(queue.getByTestId("queue-item").first()).toContainText("Three ways to encourage");
      await expect(queue.getByTestId("queue-item").first()).toContainText(/^Tomorrow · /);
      await expect(queue.getByTestId("queue-item").first()).toContainText("Scheduled");
      await expect(queue.getByTestId("queue-new-post")).toBeVisible();
      await expect(queue.locator("[data-queue-day]")).toHaveCount(0);
      await check(page, "scheduled-upcoming", scheme, queue);

      // Schedule menu (the prototype's box).
      await queue.getByTestId("phone-schedule-menu").click();
      const menu = page.getByRole("dialog").filter({ hasText: "New schedule" });
      await expect(menu.getByRole("option", { name: "Ministry schedule" })).toBeVisible();
      await check(page, "scheduled-schedule-menu", scheme, menu);
      await page.keyboard.press("Escape");

      // Drafts row: the drafts sheet.
      await queue.getByTestId("drafts-row").click();
      const sheet = page.getByTestId("phone-drafts-sheet");
      await expect(sheet.getByTestId("draft-item")).toHaveCount(2);
      await check(page, "scheduled-drafts", scheme, sheet);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    }

    // A card opens the post dialog with change time, duplicate and cancel (no per-card menu).
    await phone(page, "light");
    await page.goto(url);
    await expect(page.getByTestId("post-card-menu")).toHaveCount(0);
    await page.getByTestId("queue-item").first().getByTestId("post-card-open").click();
    const dialog = page.getByTestId("post-dialog");
    for (const name of ["Change time", "Duplicate", "Cancel post"]) await expect(dialog.getByRole("button", { name })).toBeVisible();
    await dialog.getByRole("button", { name: "Change time" }).click();
    await expect(page.getByRole("dialog", { name: "Change time" })).toBeVisible();
    await page.keyboard.press("Escape");

    // The round posting-times button opens the schedule manager; New schedule there saves through the real route.
    await page.getByTestId("phone-schedule-menu").click();
    await page.getByRole("option", { name: "New schedule" }).click();
    const schedule = page.getByTestId("phone-schedule-sheet");
    await expect(schedule.getByTestId("phone-slots")).toBeVisible();
    await schedule.getByRole("textbox", { name: "Name" }).fill("Short-form video");
    await schedule.getByRole("button", { name: "Add posting time" }).click();
    await expect(schedule.getByTestId("phone-slot")).toHaveCount(2);
    await schedule.getByTestId("phone-slot").nth(1).getByRole("radio", { name: "Sunday" }).or(schedule.getByTestId("phone-slot").nth(1).getByRole("button", { name: "Sunday" })).click();
    await check(page, "scheduled-new-schedule", "light", schedule);
    await schedule.getByRole("button", { name: "Save" }).click();
    await expect(schedule.getByRole("button", { name: /Short-form video/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(schedule).toBeHidden();
    const saved = ((await (await page.request.get(`${api}/schedules`)).json()).schedules as { name: string; slots: { day: number; time: string }[] }[]).find((item) => item.name === "Short-form video")!;
    expect(saved.slots).toContainEqual({ day: 1, time: "09:00" });
    expect(saved.slots).toContainEqual({ day: 1, time: "10:00" });
    expect(saved.slots.filter((slot) => slot.time === "10:00")).toHaveLength(6);
    await page.getByTestId("queue-posting-times").click();
    await expect(page.getByTestId("phone-schedule-sheet")).toBeVisible();
    await page.keyboard.press("Escape");
  }

  // Desktop at 1440: the three-column queue as before; the phone Publish route shows the queue there; no Publish row in the sidebar.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await expect(page.getByTestId("queue-list").locator("[data-queue-column]")).toHaveCount(3);
  await expect(page.getByTestId("phone-queue")).toHaveCount(0);
  await expect(page.getByTestId("social-toolbar")).toBeVisible();
  await page.goto(publishUrl);
  await expect(page.getByTestId("queue-list").locator("[data-queue-column]")).toHaveCount(3);
  await expect(page.getByTestId("phone-publish")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("phone analytics: period chips, stat pair, views per day, best and top posts, empty state; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = await signIn(page);
  const tenant = await workspace(page, "Grace Community Church"), empty = await ministryOwnedBy(browser, email, "Hope Fellowship"); // one owned ministry per account
  const admin = await adminDb();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  // Accounts through the test provider, renamed in the database so the shared test account is released (as social-analytics-screens.spec.ts).
  const renamed = async (platform: string, name: string) => {
    const id = await link(page, tenant, platform);
    await admin.query("begin"); await admin.query("set local session_replication_role = replica");
    await admin.query("update social_connections set external_account_ref=$1, display_name=$2 where id=$3", [`phone-analytics-${randomUUID()}`, name, id]);
    await admin.query("commit");
    return id;
  };
  const yt = await renamed("youtube", "Grace Sermons"), thr = await renamed("threads", "Grace Threads");
  const now = Date.now();
  await admin.query("begin"); await admin.query("set local session_replication_role = replica");
  for (const id of [yt, thr]) await admin.query("insert into social_analytics_refresh (tenant_id,connection_id,state,checked_at,refreshed_at,due_at) values ($1,$2,'ready',now()-interval '12 minutes',now()-interval '12 minutes',now()+interval '1 hour') on conflict (tenant_id,connection_id) do update set state='ready', refreshed_at=excluded.refreshed_at, due_at=excluded.due_at", [tenant, id]);
  let sequence = 0;
  for (const [connection, ageDays, scale] of [[yt, 20, 3], [yt, 12, 7], [yt, 4, 2], [thr, 15, 4], [thr, 6, 6]] as const) {
    const publishedAt = new Date(now - ageDays * day); publishedAt.setUTCHours(9, 5, 0, 0);
    const ref = `phone-${++sequence}`, id = randomUUID();
    await admin.query(`insert into social_posts (tenant_id,id,connection_id,status,content,idempotency_key,provider_post_ref,published_at,created_by,first_attempt_at,attempts)
      values ($1,$2,$3,'published','Synthetic post',$4,$5,$6,$7,$6,1)`, [tenant, id, connection, `phone-analytics-${randomUUID()}`, ref, publishedAt.toISOString(), owner]);
    for (const [index, metrics] of [{ views: 40 * scale, likes: 5 * scale, comments: scale }, { views: 90 * scale, likes: 9 * scale, comments: 2 * scale }].entries()) {
      const captured = new Date(Math.min(publishedAt.getTime() + (index + 1) * day, now - 20 * 60_000));
      await admin.query(`insert into social_analytics_posts (tenant_id,connection_id,provider_ref,planner_post_id,day,captured_at,published_at,metrics)
        values ($1,$2,$3,$4,($5::timestamptz at time zone 'UTC')::date,$5,$6,$7) on conflict do nothing`, [tenant, connection, ref, id, captured.toISOString(), publishedAt.toISOString(), JSON.stringify(metrics)]);
    }
  }
  for (const [connection, start, step] of [[yt, 1200, 6], [thr, 310, 2]] as const) for (let back = 40; back >= 0; back--) {
    await admin.query("insert into social_analytics_accounts (tenant_id,connection_id,day,captured_at,metrics) values ($1,$2,$3,$4,$5) on conflict do nothing",
      [tenant, connection, new Date(now - back * day).toISOString().slice(0, 10), new Date(now - back * day - 3600_000).toISOString(), JSON.stringify({ followers: start + (40 - back) * step + ((back * 7) % 5) * step })]);
  }
  await admin.query("commit");
  await admin.end();

  const url = `/workspaces/${tenant}/social/analytics`;
  const ready = async () => { await expect(page.getByTestId("analytics-page")).toHaveAttribute("data-ready", "true"); await expect(page.getByTestId("analytics-page")).not.toHaveAttribute("data-entrance", "playing"); };
  for (const scheme of ["light", "dark"] as const) {
    await phone(page, scheme);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await ready();
    const pair = page.getByTestId("phone-stat-pair").first();
    await expect(pair.getByTestId("stat-card")).toHaveCount(2);
    await expect(pair.getByTestId("stat-card").first()).toHaveAttribute("data-metric", "Follower change");
    await expect(pair.getByTestId("stat-value").first()).toBeVisible();
    await expect(page.getByTestId("phone-views-chart").getByTestId("series-chart")).toBeVisible();
    await expect(page.getByTestId("best-posts")).toContainText("Most viewed");
    await expect(page.getByTestId("posts-card").getByTestId("post-row")).toHaveCount(5);
    await expect(page.getByTestId("scope-chips").getByRole("radio")).toHaveCount(5);
    // As the prototype: no visible title, refresh line or More figures; one stat pair, the chart, Best this period and Top posts.
    await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toHaveClass(/sr-only/);
    await expect(page.getByTestId("phone-stat-pair")).toHaveCount(1);
    await expect(page.getByText("More figures")).toHaveCount(0);
    // The Analytics page is the current tab (the Social analytics page of Publish's Analytics section) with the unified menu, the Analytics page pill before.
    await expect(unifiedNavOn ? await phonePageEntry(page, "Social analytics") : page.locator("[data-phone-dock]").getByRole("link", { name: "Analytics" })).toHaveAttribute("aria-current", "page");
    if (unifiedNavOn) await closePageMenu(page); // the page menu is a sheet with a shade now: close it before tapping the page
    await check(page, "ministry-publish-social-analytics", scheme, page.getByTestId("analytics-page"));
  }
  // A platform chip narrows the report; Bottom posts from the menu.
  await page.getByTestId("scope-chips").getByRole("radio", { name: "YouTube", exact: true }).click();
  await ready();
  await expect(page.getByTestId("posts-card").getByTestId("post-row")).toHaveCount(3);
  await page.getByTestId("posts-order").click();
  await page.getByRole("menuitemradio", { name: "Bottom" }).click();
  await expect(page.getByTestId("posts-card")).toContainText("Bottom posts");

  // Empty state: no accounts connected.
  for (const scheme of ["light", "dark"] as const) {
    await phone(page, scheme);
    await page.goto(`/workspaces/${empty}/social/analytics`);
    await expect(page.getByText("No accounts connected")).toBeVisible();
    await check(page, "analytics-empty", scheme, page.getByTestId("analytics-page"));
  }

  // Desktop at 1440: the four cards, the scope select and the series card as before.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url); await ready();
  await expect(page.getByTestId("stat-card")).toHaveCount(4);
  await expect(page.getByTestId("scope-select")).toBeVisible();
  await expect(page.getByTestId("phone-stat-pair")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("phone inbox: list, full-screen thread, back, assign; desktop unchanged", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = await workspace(page, "Grace Community Church");
  for (const platform of ["instagram", "facebook"]) await link(page, tenant, platform);
  const url = `/workspaces/${tenant}/social/inbox`;
  const rows = page.getByTestId("row");

  for (const scheme of ["light", "dark"] as const) {
    await phone(page, scheme);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await expect(rows.first()).toBeVisible();
    // Prototype layout: no breadcrumbs, no visible page title or subtitle; the top bar's section pills (Social active) and the page pills
    // (Inbox active) give the context. Under the top bar: the status chips and the round filter button, then the rows.
    const header = page.locator("[data-shell-header]");
    await expect(header.getByRole("navigation", { name: /breadcrumb/i })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Social inbox", level: 1 })).toHaveClass(/sr-only/);
    await expect(page.getByTestId("list-pane").getByText("every connected account")).toHaveCount(0);
    await expect(page.locator("[data-phone-dock]").getByRole("link", { name: "Inbox" })).toHaveAttribute("aria-current", "page");
    const chips = page.getByTestId("status-chips");
    // The chips are All, Unread and one per connected network (plus Harvest only when the member has community conversations; none exist here, so no Harvest chip); Unassigned and Resolved live in the filter sheet.
    const chipNames = async () => (await chips.getByRole("button").allTextContents()).map((text) => text.trim());
    await expect.poll(async () => (await chipNames()).slice(0, 2), "All and Unread come first").toEqual(["All", "Unread"]);
    await expect.poll(async () => (await chipNames()).slice(2).sort(), "one chip per connected network, loaded with the sidebar").toEqual(["Facebook", "Instagram"]);
    await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("list-pane").getByRole("searchbox")).toHaveCount(0);
    await expect(page.getByTestId("list-pane").getByRole("combobox")).toHaveCount(0);
    // Filters and Settings sit in the round ••• button's sheet (the People pattern); a ticked Filters row means a sheet filter is active.
    const more = page.getByTestId("list-pane").locator("[data-phone-more]"), sheetMenu = page.getByRole("dialog");
    const openMore = async () => { await more.click(); await expect(sheetMenu).toBeVisible(); };
    const filterButton = { click: async () => { await openMore(); await sheetMenu.getByRole("button", { name: "Filters" }).click(); } };
    const filtersActive = async () => { await openMore(); const value = await sheetMenu.getByRole("button", { name: "Filters" }).getAttribute("aria-pressed"); await page.keyboard.press("Escape"); await expect(sheetMenu).toBeHidden(); return value === "true"; };
    expect(await filtersActive()).toBe(false);
    const listMoreBox = (await more.boundingBox())!;
    expect(listMoreBox.width).toBeGreaterThanOrEqual(44); expect(listMoreBox.height).toBeGreaterThanOrEqual(44);
    // Rows as the prototype: initials, name and time, preview, and at the end the unread tag or, once read, the network's name.
    await expect(rows.filter({ hasText: "Priya Nair" })).toHaveAttribute("data-platform", "instagram");
    expect((await rows.getByTestId("unread-dot").count()) + (await rows.getByTestId("row-caption").count()), "every row ends in the unread tag or the network name").toBe(await rows.count());
    await expect(rows.and(page.locator('[data-platform="facebook"]')).first()).toBeVisible();
    await check(page, "inbox", scheme, page.getByTestId("list-pane"));

    // Unassigned (a folder in the filter sheet) shows only unassigned conversations; the All chip returns to the full list.
    await filterButton.click();
    await page.getByTestId("filter-pane").getByTestId("folder-unassigned").click();
    await expect(page.getByTestId("filter-pane")).toBeHidden();
    await expect(rows.first()).toBeVisible();
    await expect(rows.getByTestId("assigned-marker")).toHaveCount(0);
    await chips.getByRole("button", { name: "All" }).click();
    await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    // Resolved (Done) is the other folder the chips no longer carry: it stays reachable in the same sheet, ticked while it is on.
    await filterButton.click();
    await expect(page.getByTestId("filter-pane").getByTestId("folder-unassigned")).toBeVisible();
    await page.getByTestId("filter-pane").getByTestId("folder-done").click();
    await expect(page.getByTestId("filter-pane")).toBeHidden();
    expect(await filtersActive()).toBe(true);
    await chips.getByRole("button", { name: "All" }).click();
    await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(await filtersActive()).toBe(false);

    // The filter sheet: Channels (All channels, then each account with its network mark), then the type, then the folders (the notes search sits in the list header).
    await filterButton.click();
    const sheet = page.getByTestId("filter-pane");
    await expect(sheet.getByTestId("channel-all")).toHaveAttribute("aria-current", "true");
    const accountsInSheet = sheet.locator('[data-testid^="channel-"]:not([data-testid="channel-all"])');
    await expect(accountsInSheet).toHaveCount(2);
    const instagram = accountsInSheet.and(page.locator('[data-platform="instagram"]'));
    await expect(instagram.locator('[data-platform-logo="instagram"]')).toBeVisible();
    const headings = (await sheet.locator("h3").allTextContents()).map((text) => text.toLowerCase());
    expect(headings.slice(0, 3)).toEqual(["channels", "type", "folders"]);
    await expect(sheet.getByTestId("type-comment")).toBeVisible();
    await expect(sheet.getByLabel("Search inbox notes")).toHaveCount(0);
    await expect(sheet.locator('[data-testid^="platform-"]')).toHaveCount(0);
    await expect(sheet.getByTestId("folder-unread")).toHaveCount(0);
    await check(page, "inbox-filters-open", scheme, sheet);

    // Instagram only: every row is from Instagram and the Filters row is ticked.
    await instagram.click();
    await expect(sheet).toBeHidden();
    expect(await filtersActive()).toBe(true);
    await expect(rows.first()).toBeVisible();
    await expect(rows.and(page.locator('[data-platform="facebook"]'))).toHaveCount(0);
    expect(await rows.count()).toBeGreaterThan(0);
    await check(page, "inbox-instagram", scheme, page.getByTestId("list-pane"));
    await filterButton.click();
    await expect(sheet.locator('[data-platform="instagram"][data-testid^="channel-"]')).toHaveAttribute("aria-current", "true");
    await sheet.getByTestId("channel-all").click();
    expect(await filtersActive()).toBe(false);
    await expect(rows.and(page.locator('[data-platform="facebook"]')).first()).toBeVisible();

    // The row opens the conversation sheet; the full-screen thread is one tap further, then back.
    await rows.filter({ hasText: "Priya Nair" }).click();
    if (unifiedNavOn) await page.locator("[data-conversation-sheet]").getByRole("button", { name: "Open full conversation" }).click();
    const thread = page.getByTestId("thread-pane");
    await expect(thread.getByTestId("thread-title")).toHaveText("Priya Nair");
    await expect(page.getByTestId("list-pane")).toBeHidden();
    const box = (await thread.boundingBox())!;
    expect(box.width).toBe(390); expect(box.height).toBe(844);
    await expect(thread.getByTestId("messages")).toBeVisible();
    // Prototype top bar: round back button, the name small in the middle, the More menu; no description or marker chips; the tab bar is covered.
    await expect(thread.getByTestId("thread-meta")).toHaveClass(/sr-only/);
    const back = thread.getByRole("button", { name: "Back to conversations" });
    const backBox = (await back.boundingBox())!, titleBox = (await thread.getByTestId("thread-title").boundingBox())!, moreBox = (await thread.getByTestId("thread-actions").boundingBox())!;
    expect(backBox.width).toBeGreaterThanOrEqual(44); expect(backBox.height).toBeGreaterThanOrEqual(44);
    expect(await back.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).not.toBe("0px");
    expect(Math.abs(titleBox.x + titleBox.width / 2 - 195)).toBeLessThan(2);
    expect(backBox.x).toBeLessThan(titleBox.x); expect(moreBox.x).toBeGreaterThan(titleBox.x + titleBox.width - 1);
    for (const y of [10, 834]) expect(await page.evaluate((top) => Boolean(document.elementFromPoint(195, top)?.closest('[data-testid="thread-pane"]')), y), `thread covers y=${y}`).toBe(true);
    await check(page, "inbox-thread", scheme, thread);
    await thread.getByTestId("thread-actions").click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: /Mark as (un)?read/ })).toBeVisible();
    expect((await menu.getByRole("menuitem").allTextContents()).map((text) => text.trim())).toEqual([expect.stringMatching(/^Mark as (un)?read$/), expect.stringMatching(/^(Mark done|Reopen)$/), expect.stringMatching(/^(Star|Remove star)$/)]);
    await check(page, "inbox-thread-menu", scheme, menu);
    await page.keyboard.press("Escape");
    await thread.getByRole("button", { name: "Back to conversations" }).click();
    await expect(page.getByTestId("list-pane")).toBeVisible();
    await expect(thread).toBeHidden();
  }

  // Assign from the thread's menu: the marker shows on the thread and on the row.
  await rows.filter({ hasText: "Priya Nair" }).click();
  if (unifiedNavOn) await page.locator("[data-conversation-sheet]").getByRole("button", { name: "Open full conversation" }).click();
  await page.getByTestId("thread-actions").click();
  // Each member is named; the viewer reads "Name (you)" (email when the member has no display name), never a bare "(you)".
  for (const option of await page.getByTestId("assign-option").allTextContents()) expect(option.trim()).toMatch(/^[^(\s]/);
  await expect(page.getByTestId("assign-option").filter({ hasText: /\S \(you\)$/ })).toHaveCount(1);
  await page.getByTestId("assign-option").first().click();
  await expect(page.getByTestId("phone-thread-header")).toContainText("Assigned to you");
  await page.getByRole("button", { name: "Back to conversations" }).click();
  await expect(rows.filter({ hasText: "Priya Nair" }).getByTestId("assigned-marker")).toBeVisible();

  // Inbox settings open from the Settings pop-up (Connections), not from a button on the page.
  await page.goto(`${url}?settings=connections`);
  const settingsLink = page.getByRole("dialog").getByRole("link", { name: "Inbox settings" });
  await expect(settingsLink).toBeVisible();
  expect((await settingsLink.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await settingsLink.click();
  await expect(page).toHaveURL(/\/social\/inbox\?view=settings$/);
  await expect(page.getByRole("heading", { name: "Inbox settings", level: 1 })).toBeVisible();

  // Desktop at 1440: the inbox frame with the list and thread side by side.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await expect(rows.first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  await expect(page.getByTestId("phone-thread-header")).toHaveCount(0);
  await rows.filter({ hasText: "Priya Nair" }).click();
  await expect(page.getByTestId("list-pane")).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Actions" }).or(page.getByRole("toolbar")).first()).toBeVisible();
  expect(errors).toEqual([]);
});
