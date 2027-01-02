import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { tapAdd, unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M7b part 2 (founder approval of 10 Dec 2026, phone batch 2 area 5, no new kit items): the Newsletter dashboard, campaigns and
// automations, Link in bio and Articles on phones, from the founder's harvest-mobile prototype (publish.js dashboard('Newsletter'), newsletterMain,
// workflows(false), bioList, articles()). Real routes, synthetic data, local test database; nothing is sent. 390 and 360 in light and dark: axe,
// no sideways scroll, 44px taps. Desktop at 1440 keeps its screens. Screenshots go to M7B_SHOTS (default audit-shots/); never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", timezoneId: "UTC" });
const dir = process.env.M7B_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function checkPhone(page: Page, name: string, ready: () => Promise<void>, { scope = "[data-shell-content]", widths = [390, 360] }: { scope?: string; widths?: number[] } = {}) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await ready();
    for (const mode of ["light", "dark"] as const) {
      await scheme(page, mode);
      await page.mouse.move(-10, -10);
      await page.screenshot({ path: `${dir}/m7b-${name}-${width}-${mode}.png`, fullPage: true, animations: "disabled" });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
      expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${width} ${mode} targets under 44px`).toEqual([]);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}
async function shot(page: Page, name: string) { await settleForAxe(page); await page.screenshot({ path: `${dir}/m7b-${name}.png`, animations: "disabled" }); }
const ministry = async (page: Page) => (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;

// The unified menu keeps the state behind ••• (a chip while it is on); the earlier menu has it as chips.
const filterWith = async (page: Page, name: string) => { if (!unifiedNavOn) return page.getByRole("button", { name, exact: true }).click(); await page.locator("[data-phone-more]:visible").click(); await page.getByRole("button", { name: `Filter: ${name}` }).click(); };

test("phone Newsletter: dashboard, campaigns and automations follow the prototype; desktop unchanged", async ({ page }) => {
  test.setTimeout(1_200_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = await ministry(page), root = `/workspaces/${tenant}`, api = `/api${root}/newsletter`;
  const audience = (await (await post(page, `${api}/audiences`, { name: "Everyone" })).json()).id as string;
  expect((await post(page, `${api}/lists`, { audienceId: audience, name: "Weekly list" })).status()).toBe(200);
  // Two campaigns from templates (the desktop template row).
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const template of ["weekly-update", "event-invite"]) {
    await page.goto(`${root}/newsletter/campaigns`);
    await page.locator(`section [data-template="${template}"]`).getByRole("button").click();
    await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  }

  // ---- Dashboard: the first Newsletter pill; Subscribers and Link clicks, Audience growth, Recent campaigns ------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(unifiedNavOn ? `${root}/newsletter/analytics` : `${root}/newsletter/campaigns`);
  // The Newsletter Dashboard is a page of Publish's Analytics section with the unified menu, the Newsletter section's first pill before.
  // A slow phone shows the dashboard from the first HTML, before any script has run, not the computer's screen.
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  await page.goto(`${root}/newsletter/dashboard`);
  await expect(page.getByTestId("phone-newsletter-dashboard")).toBeVisible();
  await expect(page.getByTestId("phone-newsletter-dashboard").getByTestId("stat-card")).toHaveCount(2);
  await page.unroute(/\/_next\/static\/.*\.js/);
  await page.goto(`${root}/newsletter/dashboard`);
  const dashboard = page.getByTestId("phone-newsletter-dashboard");
  const dashboardReady = async () => { await expect(dashboard).toBeVisible(); await expect(dashboard.getByTestId("stat-card")).toHaveCount(2); };
  await dashboardReady();
  await expect(dashboard.getByTestId("stat-card").first()).toHaveAttribute("data-metric", "Subscribers");
  await expect(dashboard.getByTestId("phone-views-chart")).toContainText("Audience growth");
  await expect(dashboard.getByTestId("newsletter-recent-empty")).toBeVisible();
  await checkPhone(page, "newsletter-dashboard", dashboardReady);

  // ---- Campaigns: search with More and +, the All / Draft / Scheduled / Sent chips, count, rows; + opens the templates full screen -----------
  await page.goto(`${root}/newsletter/campaigns`);
  const rows = page.locator("[data-campaign-row]");
  const campaignsReady = async () => { await expect(rows).toHaveCount(2); };
  await campaignsReady();
  await expect(page.locator("[data-phone-count]")).toHaveText("2 newsletters");
  await expect(page.locator("#nl-templates")).toBeHidden();
  await checkPhone(page, "newsletter-campaigns", campaignsReady);
  await filterWith(page, "Sent");
  await expect(rows).toHaveCount(0);
  if (unifiedNavOn) await page.getByTestId("tool-filter").click();
  await filterWith(page, "Draft");
  await expect(rows).toHaveCount(2);
  if (unifiedNavOn) await page.getByTestId("tool-filter").click();
  await page.locator(unifiedNavOn ? "[data-phone-more]:visible" : "[data-campaigns-more]").click();
  await expect(page.getByRole(unifiedNavOn ? "button" : "menuitemradio", { name: /status/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await tapAdd(page);
  const picker = page.getByRole("dialog");
  await expect(picker).toBeVisible();
  expect((await picker.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  await shot(page, "newsletter-templates-390-light");
  await page.keyboard.press("Escape");

  // ---- Campaign editor: no breadcrumb on the phone (shell back arrow and title pill) ----------------------------------------------------------
  await rows.first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/);
  // The editor is the builder screen: its own header with Back, and the shell's header and dock are away.
  await expect(page.locator("[data-builder-screen] header").getByRole("link", { name: "Back" })).toBeVisible();
  await expect(page.locator("[data-shell-header]")).toBeHidden();
  await expect(page.locator("main nav[aria-label=breadcrumb]:visible")).toHaveCount(0);
  await shot(page, "newsletter-editor-390-light");

  // ---- Automations: cards with a switch (off until the automation has steps) -----------------------------------------------------------------
  await page.goto(`${root}/newsletter/automations`);
  await expect(page.getByText("No automations yet").first()).toBeVisible();
  await tapAdd(page);
  const create = page.getByRole("dialog");
  expect((await create.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  await create.getByLabel("Name").fill("Welcome series");
  await create.getByRole("button", { name: /create|start/i }).last().click();
  await expect(page).toHaveURL(/\/newsletter\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await page.goto(`${root}/newsletter/automations`);
  const card = page.locator("[data-automation-card]");
  const automationsReady = async () => { await expect(card).toHaveCount(1); };
  await automationsReady();
  await expect(card.getByRole("switch")).toBeDisabled();
  await expect(card).toContainText("Welcome series");
  await checkPhone(page, "newsletter-automations", automationsReady);

  // ---- Desktop 1440 unchanged -----------------------------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/newsletter/campaigns`);
  await expect(page.locator("#nl-templates")).toBeVisible();
  // The computer list is one card of rows (drawn, missing screens "news"); the phone's own rows stay out of sight.
  await expect(page.locator("[data-newsletter-rows]")).toBeVisible();
  await expect(page.locator("[data-newsletter-phone-rows]")).toBeHidden();
  await shot(page, "newsletter-campaigns-1440-light");
  await page.goto(`${root}/newsletter/dashboard`);
  await expect(page.getByTestId("phone-newsletter-dashboard")).toHaveCount(0);
  await expect(page.locator('[data-sidebar="sidebar"]').first().getByRole("link", { name: "Dashboard", exact: true })).toHaveCount(0);
  await shot(page, "newsletter-dashboard-1440-light");
  await page.goto(`${root}/newsletter/automations`);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(card.first()).toBeHidden();
  await shot(page, "newsletter-automations-1440-light");
  expect(errors).toEqual([]);
});

test("phone Link in bio and Articles follow the prototype; desktop unchanged", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = await ministry(page), root = `/workspaces/${tenant}`;

  // ---- Link in bio: the one-screen builder (no breadcrumb, no bottom bar), Preview in the drawer, Back returns to it -------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${root}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]");
  const bioReady = async () => { await expect(builder).toBeVisible(); };
  await bioReady();
  await expect(builder).toContainText("Grace Community Church");
  await expect(page.locator("main nav[aria-label=breadcrumb]:visible")).toHaveCount(0);
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await checkPhone(page, "bio-builder", bioReady);
  // Page views and link clicks from the owner view (aggregate, last 30 days).
  await builder.locator('[data-builder-section="numbers"]').click();
  const numbers = page.locator('[data-builder-panel="numbers"]');
  await expect(numbers.getByTestId("stat-card")).toHaveCount(2);
  await expect(numbers.getByTestId("stat-card").first()).toHaveAttribute("data-metric", "Page views");
  await page.keyboard.press("Escape");
  await expect(numbers).toHaveCount(0);
  const previewDrawer = page.locator("[data-bio-preview-drawer]");
  await page.locator("[data-bio-preview-open]").click();
  await expect(previewDrawer).toBeVisible();
  // Truly full screen: the public page edge to edge, no phone frame, under a 44px back arrow.
  await expect(previewDrawer.locator("[data-bio-preview]")).toHaveCount(0);
  expect((await previewDrawer.locator("[data-bio-preview-page]").boundingBox())!.width).toBeGreaterThanOrEqual(389);
  expect((await previewDrawer.getByRole("button", { name: "Back" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(page, "bio-preview-390-light");
  // The arrow returns to the builder. (The device's own Back closes drawers only with the app-wide change in #866.)
  await previewDrawer.getByRole("button", { name: "Back" }).click();
  await expect(previewDrawer).toHaveCount(0);
  await bioReady();
  await page.locator("[data-bio-more]").click();
  await expect(page.getByRole("menuitem", { name: /Messages/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // ---- Articles: search with More and +, the All / Published / Draft / Scheduled chips, count, rows ---------------------------------------------
  for (let n = 0; n < 2; n++) expect((await post(page, `/api${root}/blog/posts`, {})).ok()).toBe(true);
  await page.goto(`${root}/blog`);
  const articles = page.locator("[data-article-row]");
  const blogReady = async () => { await expect(articles).toHaveCount(2); };
  await blogReady();
  await expect(page.locator("[data-phone-count]")).toHaveText("2 articles");
  await checkPhone(page, "articles", blogReady);
  await filterWith(page, "Published");
  await expect(articles).toHaveCount(0);
  if (unifiedNavOn) await page.getByTestId("tool-filter").click();
  else await page.getByRole("button", { name: "All", exact: true }).click();
  if (unifiedNavOn) { await page.locator("[data-phone-more]:visible").click(); await page.getByRole("button", { name: "Blog settings" }).click(); }
  else { await page.locator("[data-blog-more]").click(); await page.getByRole("menuitem", { name: "Blog settings" }).click(); }
  const settings = page.getByRole("dialog");
  await expect(settings).toBeVisible();
  expect((await settings.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  await shot(page, "articles-settings-390-light");
  await page.keyboard.press("Escape");
  await articles.first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/blog\/[0-9a-f-]{36}$/);
  await expect(page.locator("main nav[aria-label=breadcrumb]:visible")).toHaveCount(0);
  await shot(page, "article-editor-390-light");

  // ---- Desktop 1440 unchanged -----------------------------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/blog`);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(articles.first()).toBeHidden();
  await expect(page.getByRole("button", { name: "Blog settings" })).toBeVisible();
  await shot(page, "articles-1440-light");
  await page.goto(`${root}/link-in-bio`);
  await expect(page.locator("[data-builder-screen]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Messages" })).toBeVisible();
  await shot(page, "bio-1440-light");
  expect(errors).toEqual([]);
});
