import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { showAds } from "./helpers/ads";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M7b (founder approval of 10 Dec 2026, phone batch 2 area 5, no new kit items): the Social Dashboard, Auto-DM and Ads on phones,
// from the founder's harvest-mobile prototype (publish.js dashboard('Social'), workflows(true), ads()). Real routes with the non-production fake
// providers and synthetic analytics rows; sending stays hard-off. 390 and 360 in light and dark: axe, no sideways scroll, 44px taps. Desktop at 1440
// keeps its screens. Screenshots go to M7B_SHOTS (default audit-shots/); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", timezoneId: "UTC" });
const dir = process.env.M7B_SHOTS ?? "audit-shots";
const credential = "harvest-test-credential";
const day = 86_400_000;
const releaseAfter = releaseSocialConnectionsAfterEach();
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** 390 and 360 (or the given widths), light and dark: a screenshot each, no sideways scroll, 44px targets, axe (WCAG 2.2 AA). `ready` runs after each resize. */
async function checkPhone(page: Page, name: string, ready: () => Promise<void>, { scope = "[data-shell-content]", widths = [390, 360] }: { scope?: string; widths?: number[] } = {}) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await ready();
    for (const mode of ["light", "dark"] as const) {
      await scheme(page, mode);
      await expect(page.locator('[data-slot="skeleton"]:visible'), `${name} ${width} ${mode} loading`).toHaveCount(0);
      await page.mouse.move(-10, -10);
      await page.screenshot({ path: `${dir}/m7b-${name}-${width}-${mode}.png`, fullPage: true, animations: "disabled" });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
      expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${width} ${mode} targets under 44px`).toEqual([]);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    }
  }
  await scheme(page, "light");
}
async function desktop(page: Page, name: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/m7b-${name}-1440-light.png`, animations: "disabled" });
}
async function adminDb() {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  return admin;
}
const link = async (page: Page, tenant: string, platform: string) => {
  const response = await post(page, `/api/workspaces/${tenant}/social/connections`, { provider: "fake", credential, accountRef: `test-${platform}` });
  expect(response.status()).toBe(201);
  return (await response.json()).connection.id as string;
};

test("phone Social Dashboard and Auto-DM follow the prototype; desktop unchanged", async ({ page }) => {
  test.setTimeout(1_200_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const email = await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  releaseAfter(tenant);
  const root = `/workspaces/${tenant}`, api = `/api${root}/social`;

  // Instagram and Facebook through the test provider (inbox conversations and Auto-DM), plus a renamed YouTube account with synthetic analytics rows.
  const ig = await link(page, tenant, "instagram");
  await link(page, tenant, "facebook");
  const admin = await adminDb();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  const yt = await link(page, tenant, "youtube");
  await admin.query("begin"); await admin.query("set local session_replication_role = replica");
  await admin.query("update social_connections set external_account_ref=$1, display_name=$2 where id=$3", [`m7b-${randomUUID()}`, "Grace Sermons", yt]);
  await admin.query("insert into social_analytics_refresh (tenant_id,connection_id,state,checked_at,refreshed_at,due_at) values ($1,$2,'ready',now()-interval '12 minutes',now()-interval '12 minutes',now()+interval '1 hour') on conflict (tenant_id,connection_id) do update set state='ready', refreshed_at=excluded.refreshed_at, due_at=excluded.due_at", [tenant, yt]);
  const now = Date.now();
  for (const [ageDays, scale] of [[20, 3], [12, 7], [4, 2]] as const) {
    const publishedAt = new Date(now - ageDays * day); publishedAt.setUTCHours(9, 5, 0, 0);
    const ref = `m7b-${randomUUID()}`, id = randomUUID();
    await admin.query(`insert into social_posts (tenant_id,id,connection_id,status,content,idempotency_key,provider_post_ref,published_at,created_by,first_attempt_at,attempts)
      values ($1,$2,$3,'published','Synthetic post',$4,$5,$6,$7,$6,1)`, [tenant, id, yt, `m7b-${randomUUID()}`, ref, publishedAt.toISOString(), owner]);
    for (const [index, metrics] of [{ views: 40 * scale, reach: 30 * scale, likes: 5 * scale, comments: scale }, { views: 90 * scale, reach: 70 * scale, likes: 9 * scale, comments: 2 * scale }].entries()) {
      const captured = new Date(Math.min(publishedAt.getTime() + (index + 1) * day, now - 20 * 60_000));
      await admin.query(`insert into social_analytics_posts (tenant_id,connection_id,provider_ref,planner_post_id,day,captured_at,published_at,metrics)
        values ($1,$2,$3,$4,($5::timestamptz at time zone 'UTC')::date,$5,$6,$7) on conflict do nothing`, [tenant, yt, ref, id, captured.toISOString(), publishedAt.toISOString(), JSON.stringify(metrics)]);
    }
  }
  await admin.query("commit");
  await admin.end();

  // ---- Social Dashboard: the last page pill; Reach or Views and Engagement, People reached, Conversations ----------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  // The Dashboard is the first page of Publish's Analytics section: its first tab with the unified menu, the Social section's first pill before.
  await page.goto(unifiedNavOn ? `${root}/social/analytics` : `${root}/social/publish`);
  await page.goto(`${root}/social/dashboard`);
  const dashboard = page.getByTestId("phone-social-dashboard");
  const dashboardReady = async () => { await expect(dashboard).toHaveAttribute("data-ready", "true"); };
  await dashboardReady();
  await expect(dashboard.getByTestId("phone-stat-pair").getByTestId("stat-card")).toHaveCount(2);
  await expect(dashboard.getByTestId("stat-card").nth(1)).toHaveAttribute("data-metric", "Engagement");
  await expect(dashboard.getByTestId("phone-views-chart")).toBeVisible();
  await expect(dashboard.getByTestId("dashboard-conversation")).toHaveCount(3);
  await expect(page.locator("nav[aria-label=Breadcrumb]:visible")).toHaveCount(0);
  await checkPhone(page, "social-dashboard", dashboardReady);
  // From a phone's browser the figures and conversations arrive with the page, and hydrate over it without a mismatch.
  const mismatches: string[] = [];
  page.on("console", (message) => { if (/hydrat/i.test(message.text())) mismatches.push(message.text().slice(0, 300)); });
  await page.setViewportSize({ width: 390, height: 844 });
  const browser = await page.context().newCDPSession(page), desktopAgent = await page.evaluate(() => navigator.userAgent);
  // A production build has a service worker, which would fetch the page with the browser's own name and not the phone's.
  await browser.send("Network.enable");
  await browser.send("Network.setBypassServiceWorker", { bypass: true });
  await browser.send("Network.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36" });
  const inboxReads: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/social/inbox") && request.method() === "POST") inboxReads.push(request.url()); });
  const served = await (await page.goto(`${root}/social/dashboard`))!.text();
  expect(served).toContain('data-testid="stat-card"');
  expect(served).toContain('data-testid="dashboard-conversation"');
  await dashboardReady();
  await expect(dashboard.getByTestId("dashboard-conversation")).toHaveCount(3);
  await page.waitForLoadState("networkidle");
  expect(inboxReads, "the server's conversations are not read again by the browser").toEqual([]);
  expect(mismatches).toEqual([]);
  expect(errors).toEqual([]);
  await browser.send("Network.setUserAgentOverride", { userAgent: desktopAgent });
  // A conversation opens full screen in the inbox; See all opens the inbox list.
  await page.setViewportSize({ width: 390, height: 844 });
  await dashboard.getByTestId("dashboard-conversation").first().click();
  await expect(page).toHaveURL(/\/social\/inbox\?item=/);
  await expect(page.getByTestId("thread-pane")).toBeVisible();
  await page.goto(`${root}/social/dashboard`);
  await dashboardReady();
  await dashboard.getByTestId("dashboard-see-inbox").click();
  await expect(page).toHaveURL(new RegExp(`${root}/social/inbox$`));

  // ---- Auto-DM list: prototype cards (tile, name, trigger, keyword -> reply, account and switch), sending-off banner -------------------------
  const rule = (name: string, keywords: string[], text: string) => ({ name, trigger: "comment", postId: null, postRef: null, entryKey: null,
    match: { mode: "contains", caseSensitive: false, keywords, exclude: [], stop: [] }, response: { text, publicReply: null, fileId: null, quickReplies: [], followup: null },
    purpose: "service", serviceOnly: true, cooldownMinutes: 1440, recipientDaily: 1, ruleDaily: 50, hours: "skip", handoffUserId: null });
  for (const [name, words, text] of [["Prayer night guide", ["guide"], "Here is the prayer night guide. See you Wednesday!"], ["Small groups", ["groups", "join"], "Thanks for asking! Our small groups meet on Tuesdays."]] as const) {
    const created = await post(page, `${api}/auto-dm`, { connectionId: ig, rule: rule(name, [...words], text) });
    expect(created.status(), await created.text()).toBe(201);
  }
  await page.goto(`${root}/social/auto-dm`);
  const board = page.getByTestId("auto-dm-board");
  const boardReady = async () => { await expect(board.getByTestId("rule-card")).toHaveCount(2); };
  await boardReady();
  await expect(page.getByTestId("hard-off-banner")).toBeVisible();
  await expect(page.getByTestId("hard-off-notice")).toBeHidden();
  await expect(page.getByTestId("board-tiles")).toBeHidden();
  const prayer = board.getByTestId("rule-card").filter({ hasText: "Prayer night guide" });
  await expect(prayer.getByTestId("rule-flow")).toContainText("guide");
  await expect(prayer.getByTestId("rule-flow")).toContainText("Here is the prayer night guide");
  await expect(prayer).toContainText("Off");
  await checkPhone(page, "auto-dm-list", boardReady);
  // Templates and Working hours stay as chips.
  await page.setViewportSize({ width: 390, height: 844 });
  await board.getByRole("button", { name: "Templates" }).click();
  await expect(page).toHaveURL(/tab=templates/);
  await board.getByRole("button", { name: "Messages", exact: true }).click();

  // ---- Rule: full screen with its own back and menu, four summary rows, test mode in the drawer, full-screen review ---
  await prayer.getByTestId("rule-card-open").click();
  await expect(page).toHaveURL(/\/social\/auto-dm\/[0-9a-f-]{36}$/);
  const ruleReady = async () => { await expect(page.getByTestId("rule-editor")).toBeVisible(); };
  await ruleReady();
  await expect(page.getByTestId("phone-detail-back")).toBeVisible();
  await expect(page.locator("[data-rule-row]")).toHaveCount(4);
  await checkPhone(page, "auto-dm-rule", ruleReady);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("open-test-mode").click();
  const drawer = page.getByTestId("test-mode-drawer");
  await expect(drawer).toBeVisible();
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/m7b-auto-dm-test-390-light.png`, animations: "disabled" });
  expect.soft(await smallTouchTargets(page, { scope: "[data-testid=test-mode-drawer]", heightOnly: true })).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await page.getByTestId("start-review").click();
  const review = page.getByTestId("enable-review");
  await expect(review).toBeVisible();
  await expect(review.getByText("Preparing the review")).toBeHidden();
  expect((await review.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/m7b-auto-dm-review-390-light.png`, animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.locator("[data-rule-menu]").click();
  await page.getByTestId("rule-menu-activity").click();
  await expect(page).toHaveURL(/tab=activity/);
  await page.setViewportSize({ width: 390, height: 844 });
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/m7b-auto-dm-activity-390-light.png`, fullPage: true, animations: "disabled" });

  // ---- Desktop 1440 unchanged: the analytics screen at the dashboard address, desktop rule rows, tiles, notice and the rule tabs -------------
  await page.goto(`${root}/social/dashboard`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId("analytics-page")).toBeVisible();
  await expect(page.locator('[data-sidebar="sidebar"]').first().getByRole("link", { name: "Dashboard", exact: true })).toHaveCount(0);
  await desktop(page, "social-dashboard");
  await page.goto(`${root}/social/auto-dm`);
  await expect(page.getByTestId("board-tiles")).toBeVisible();
  await expect(page.getByTestId("hard-off-notice")).toBeVisible();
  await expect(page.getByTestId("hard-off-banner")).toBeHidden();
  await expect(page.getByTestId("rule-card").first()).toBeHidden();
  await expect(page.getByRole("link", { name: "Edit" }).first()).toBeVisible();
  await desktop(page, "auto-dm-list");
  await page.getByRole("link", { name: "Prayer night guide" }).click();
  await expect(page.getByRole("link", { name: "All automatic messages" })).toBeVisible();
  await expect(page.getByTestId("open-test-mode")).toBeHidden();
  await desktop(page, "auto-dm-rule");
  expect(errors).toEqual([]);
});

test("phone Social Dashboard with no account: the notice is in the served page, once; desktop shows Analytics", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const path = `/workspaces/${tenant}/social/dashboard`, notice = "Connect a social account to see how your posts perform.";
  // As served, before any script runs.
  expect(await (await page.request.get(path)).text()).toContain(notice);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await expect(page.getByTestId("phone-social-dashboard")).toHaveCount(1);
  await expect(page.getByText(notice).filter({ visible: true })).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(path);
  await expect(page.getByTestId("analytics-page")).toBeVisible();
  await expect(page.getByTestId("phone-social-dashboard")).toHaveCount(0);
});

test("phone Ads follow the prototype: account, Create and More, level chips, Spend and Link clicks, campaign cards; desktop unchanged", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  await showAds(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  releaseAfter(tenant);
  await link(page, tenant, "facebook");
  const root = `/workspaces/${tenant}`;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${root}/social/ads`);
  await page.locator("[data-ads-find]").click();
  await expect(page.locator("[data-ads-account]:visible")).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).first().click();
  await expect(page.locator('[data-ads-ready="true"]')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const adsReady = async () => { await expect(page.locator('[data-ads-ready="true"]')).toBeVisible(); await expect(page.locator("[data-ads-phone-cards]")).toBeVisible(); };
  await adsReady();
  await expect(page.locator("[data-ads-phone-summary] [data-testid=stat-card]")).toHaveCount(2);
  await expect(page.locator("[data-ads-phone-summary]")).toContainText("Link clicks");
  await expect(page.locator("[data-ads-card]").filter({ hasText: "Easter service invitation" })).toContainText("Reach");
  await expect(page.locator('[data-slot="data-table-results"]:visible')).toHaveCount(0);
  await expect(page.locator("[data-phone-count]")).toHaveText(/\d+ campaigns?/);
  await checkPhone(page, "ads", adsReady);
  await page.setViewportSize({ width: 390, height: 844 });
  // More holds the other pages and Refresh; the chips switch level; a card opens the edit panel full width.
  await page.locator(unifiedNavOn ? "[data-phone-more]:visible" : "[data-ads-more]").click();
  for (const name of ["Refresh", "Overview", "Rules", "Lead forms and leads", "Boost a post"]) await expect(page.getByRole(unifiedNavOn ? "button" : "menuitem", { name }).or(page.getByRole("link", { name }))).toBeVisible();
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/m7b-ads-more-390-light.png`, animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ad sets", exact: true }).click();
  await expect(page.locator("[data-phone-count]")).toHaveText(/\d+ ad sets?/);
  await page.getByRole("button", { name: "Campaigns", exact: true }).click();
  await page.locator("[data-ads-card]").filter({ hasText: "Easter service invitation" }).locator("[data-ads-open]").click();
  const panel = page.locator("[data-ads-panel]");
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/m7b-ads-edit-390-light.png`, animations: "disabled" });
  await page.keyboard.press("Escape");

  // New ad: the mode choice is a select on phones (it does not fit one segmented row).
  await page.goto(`${root}/social/ads/new`);
  const wizardReady = async () => { await expect(page.locator("[data-ads-mode-select]")).toBeVisible(); };
  await wizardReady();
  await checkPhone(page, "ads-new", wizardReady, { widths: [390] });
  // Rules and leads: the shell's back arrow, no in-page back link.
  for (const sub of ["rules", "leads"]) {
    await page.goto(`${root}/social/ads/${sub}`);
    await expect(page.locator("[data-phone-back]")).toBeVisible();
    await expect(page.locator("main a:visible").filter({ has: page.locator("svg.lucide-arrow-left") })).toHaveCount(0);
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/m7b-ads-${sub}-390-light.png`, fullPage: true, animations: "disabled" });
  }

  // Desktop 1440 unchanged: the header buttons, the four summary cards and the table; no phone cards.
  await page.goto(`${root}/social/ads`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('[data-ads-ready="true"]')).toBeVisible();
  await expect(page.locator("[data-ads-summary] [data-testid=stat-card]")).toHaveCount(4);
  await expect(page.locator("[data-ads-phone-cards]")).toBeHidden();
  await expect(page.getByRole("tab", { name: /Campaigns/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Overview" })).toBeVisible();
  await desktop(page, "ads");
  await page.goto(`${root}/social/ads/new`);
  await expect(page.getByRole("radio", { name: "Boost a post" })).toBeVisible();
  await expect(page.locator("[data-ads-mode-select]")).toBeHidden();
  await desktop(page, "ads-new");
  expect(errors).toEqual([]);
});
