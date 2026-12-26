import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M18: natural posting times on a schedule (the switch in the schedule form, and queue posts placed a few minutes into the slot),
// and "times usual" on top posts in phone analytics. 390 and 360 in light and dark; desktop 1440 keeps working. Synthetic data and the local test
// database only; the fake provider sends nothing.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", timezoneId: "UTC", deviceScaleFactor: 2 });
const shots = process.env.M18_SHOTS ?? "/tmp/m18-shots";
const credential = "harvest-test-credential";
const day = 86_400_000;
const releaseAfter = releaseSocialConnectionsAfterEach();
const widths = [390, 360] as const;

async function tapTargets(scope: Locator, name: string) {
  for (const item of await scope.locator('button, a[href], input:not([type="file"]):not([aria-hidden="true"]), select, [role="switch"], [role="menuitem"], [role="menuitemradio"]').all()) {
    if (!(await item.isVisible())) continue;
    const box = await item.boundingBox();
    // A switch's hit area is its label row (44px); the thumb itself is the kit's size.
    if ((await item.getAttribute("role")) === "switch") { const row = await item.locator("xpath=..").boundingBox(); if (row) expect(row.height, `${name}: switch row`).toBeGreaterThanOrEqual(43.5); continue; }
    // A unified-phone chip is 31px tall with an absolutely placed ::after that extends its hit area (globals.css); count that extension.
    const height = box && await item.evaluate((element, own) => {
      const style = getComputedStyle(element, "::after");
      if (style.position !== "absolute" || style.content === "none" || style.content === "normal" || style.pointerEvents === "none" || getComputedStyle(element).position === "static") return own;
      const top = parseFloat(style.top), bottom = parseFloat(style.bottom);
      return Number.isNaN(top) || Number.isNaN(bottom) ? own : Math.max(own, own - Math.min(top, 0) - Math.min(bottom, 0));
    }, box.height);
    if (box) expect(height, `${name}: ${await item.getAttribute("aria-label") ?? await item.innerText().catch(() => "")}`).toBeGreaterThanOrEqual(43.5);
  }
}
async function check(page: Page, name: string, width: number, scheme: string, scope: Locator) {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]'), `${name} ${scheme} still loading`).toHaveCount(0);
  await settleForAxe(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${scheme} overflow`).toBe(true);
  await tapTargets(scope, `${name} ${width} ${scheme}`);
  await page.mouse.move(-10, -10);
  await page.evaluate(() => { const active = document.activeElement as HTMLElement | null; if (active && !active.closest('[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]')) active.blur(); });
  await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true, animations: "disabled" });
}
async function phone(page: Page, width: number, scheme: "light" | "dark") {
  await page.setViewportSize({ width, height: 844 });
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
async function adminDb() {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  return admin;
}

async function openPostingTimes(page: Page) {
  if (unifiedNavOn) {
    await page.locator("[data-phone-more]:visible").click();
    await page.getByRole("dialog").getByRole("button", { name: "Posting times" }).click();
    return;
  }
  await page.getByTestId("queue-posting-times").click();
}

test("natural posting times: the schedule switch on phones, queue posts a few minutes into the slot; desktop keeps the dialog", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = await workspace(page, "Grace Community Church");
  const api = `/api/workspaces/${tenant}/social`, url = `/workspaces/${tenant}/social/planner?view=queue`;
  const accounts = [await link(page, tenant, "twitter")];
  const every = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ day: weekday, time: "09:00" }));
  const created = await page.request.post(`${api}/schedules`, { headers: { origin }, data: { name: "Ministry schedule", timezone: "UTC", slots: every } });
  expect(created.status()).toBe(201);
  const schedule = (await created.json()).schedule as { id: string; natural: boolean; version: number };
  expect(schedule.natural).toBe(false);

  for (const width of widths) for (const scheme of ["light", "dark"] as const) {
    await phone(page, width, scheme);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await openPostingTimes(page);
    const sheet = page.getByTestId("phone-schedule-sheet");
    await sheet.getByRole("button", { name: /Ministry schedule/ }).click();
    const toggle = sheet.getByRole("switch", { name: "Natural posting times" });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(sheet.getByTestId("phone-slots")).toBeVisible();
    await check(page, "m18-schedule-natural", width, scheme, sheet);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }

  // Turn it on through the phone form and save through the real route.
  await phone(page, 390, "light");
  await page.goto(url);
  await openPostingTimes(page);
  const sheet = page.getByTestId("phone-schedule-sheet");
  // A new schedule starts with natural times off, as the stored default.
  await sheet.getByRole("button", { name: "New schedule" }).click();
  await expect(sheet.getByRole("switch", { name: "Natural posting times" })).toHaveAttribute("aria-checked", "false");
  await sheet.getByRole("button", { name: "Back" }).click();
  await sheet.getByRole("button", { name: /Ministry schedule/ }).click();
  await sheet.getByText("Natural posting times").click();
  await expect(sheet.getByRole("switch", { name: "Natural posting times" })).toHaveAttribute("aria-checked", "true");
  await check(page, "m18-schedule-natural-on", 390, "light", sheet);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("button", { name: /Ministry schedule/ })).toBeVisible();
  await page.keyboard.press("Escape");
  const saved = ((await (await page.request.get(`${api}/schedules`)).json()).schedules as { id: string; natural: boolean; version: number }[]).find((item) => item.id === schedule.id)!;
  expect(saved.natural).toBe(true);

  // A post sent to the next free slot lands a few minutes after 09:00, never before now.
  const draft = (await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content: "Join us for prayer this week.", connectionIds: accounts } })).json()).draft as { id: string; version: number };
  const response = await page.request.patch(`${api}/drafts/${draft.id}`, { headers: { origin }, data: { action: "schedule", version: draft.version, target: { kind: "next", scheduleId: schedule.id } } });
  expect(response.status(), await response.text()).toBe(200);
  const at = new Date(((await response.json()).draft.destinations as { scheduledFor: string }[])[0].scheduledFor);
  expect(at.getTime()).toBeGreaterThan(Date.now());
  expect(at.getUTCHours()).toBe(9);
  expect(at.getUTCMinutes()).toBeGreaterThanOrEqual(1);
  expect(at.getUTCMinutes()).toBeLessThanOrEqual(15);
  for (const scheme of ["light", "dark"] as const) {
    await phone(page, 390, scheme);
    await page.goto(url);
    const item = page.getByTestId("phone-queue").getByTestId("queue-item");
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(`9:${String(at.getUTCMinutes()).padStart(2, "0")}`);
    await check(page, "m18-queue-natural", 390, scheme, page.getByTestId("phone-queue"));
  }

  // Desktop at 1440: the schedule dialog as before, with the same switch.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await expect(page.getByTestId("queue-list").locator("[data-queue-column]")).toHaveCount(3);
  await expect(page.getByTestId("phone-queue")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("times usual: a top post well above its account's usual shows the multiple on phones; desktop unchanged", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = await signIn(page);
  const tenant = await workspace(page, "Grace Community Church");
  const admin = await adminDb();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  const id = await link(page, tenant, "youtube");
  await admin.query("begin"); await admin.query("set local session_replication_role = replica");
  await admin.query("update social_connections set external_account_ref=$1, display_name='Grace Sermons' where id=$2", [`m18-${randomUUID()}`, id]);
  await admin.query("insert into social_analytics_refresh (tenant_id,connection_id,state,checked_at,refreshed_at,due_at) values ($1,$2,'ready',now()-interval '12 minutes',now()-interval '12 minutes',now()+interval '1 hour') on conflict (tenant_id,connection_id) do update set state='ready', refreshed_at=excluded.refreshed_at, due_at=excluded.due_at", [tenant, id]);
  const now = Date.now();
  // Views 700, 200, 300, 250: the account's usual is 275, so the first post is 2.5 times its usual.
  let sequence = 0;
  for (const [ageDays, views, likes] of [[20, 700, 20], [14, 200, 4], [9, 300, 6], [4, 250, 5]] as const) {
    const publishedAt = new Date(now - ageDays * day); publishedAt.setUTCHours(9, 5, 0, 0);
    const ref = `m18-${++sequence}`, post = randomUUID();
    await admin.query(`insert into social_posts (tenant_id,id,connection_id,status,content,idempotency_key,provider_post_ref,published_at,created_by,first_attempt_at,attempts)
      values ($1,$2,$3,'published','Synthetic post',$4,$5,$6,$7,$6,1)`, [tenant, post, id, `m18-${randomUUID()}`, ref, publishedAt.toISOString(), owner]);
    const captured = new Date(Math.min(publishedAt.getTime() + day, now - 20 * 60_000));
    await admin.query(`insert into social_analytics_posts (tenant_id,connection_id,provider_ref,planner_post_id,day,captured_at,published_at,metrics)
      values ($1,$2,$3,$4,($5::timestamptz at time zone 'UTC')::date,$5,$6,$7) on conflict do nothing`, [tenant, id, ref, post, captured.toISOString(), publishedAt.toISOString(), JSON.stringify({ views, likes })]);
  }
  for (let back = 40; back >= 0; back--) await admin.query("insert into social_analytics_accounts (tenant_id,connection_id,day,captured_at,metrics) values ($1,$2,$3,$4,$5) on conflict do nothing",
    [tenant, id, new Date(now - back * day).toISOString().slice(0, 10), new Date(now - back * day - 3600_000).toISOString(), JSON.stringify({ followers: 1200 + (40 - back) * 3 })]);
  await admin.query("commit");
  await admin.end();

  const url = `/workspaces/${tenant}/social/analytics`;
  const ready = async () => { await expect(page.getByTestId("analytics-page")).toHaveAttribute("data-ready", "true"); await expect(page.getByTestId("analytics-page")).not.toHaveAttribute("data-entrance", "playing"); };
  for (const width of widths) for (const scheme of ["light", "dark"] as const) {
    await phone(page, width, scheme);
    await page.goto(url);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await ready();
    const rows = page.getByTestId("posts-card").getByTestId("post-row");
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toContainText("2.5× usual");
    await expect(page.getByTestId("posts-card").getByText(/× usual/)).toHaveCount(1);
    await expect(page.getByTestId("best-posts")).toContainText("2.5× usual");
    await check(page, "m18-analytics-usual", width, scheme, page.getByTestId("analytics-page"));
    // The page scrolls inside the shell: a second shot with Top posts in view.
    await page.getByTestId("posts-card").scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 0));
    await page.screenshot({ path: `${shots}/m18-analytics-top-posts-${width}-${scheme}.png`, animations: "disabled" });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url); await ready();
  await expect(page.getByTestId("stat-card")).toHaveCount(4);
  await expect(page.getByTestId("phone-stat-pair")).toHaveCount(0);
  expect(errors).toEqual([]);
});
