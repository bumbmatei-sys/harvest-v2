import { execFile } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { ministryOwnedBy } from "./helpers/ministry";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { unifiedNavOn } from "./helpers/unified-nav";

// Founder decisions of 4 Dec 2026 on phones (390px): list pages keep the title row with the count and round actions; People rows read
// "role · organization" with a star; People chips are All, the two most used tags and Starred; Home always shows its four sections, empty or
// not. Uses the demo ministry seed (`npm run demo:seed`, docs/setup/demo-ministry.md) against the local test database only. Synthetic data.
// Screenshots go to GAPS_SHOTS (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.GAPS_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** `targets` limits the 44px check (Tasks: its header only; the round task checks are a separate, earlier finding). */
async function audit(page: Page, name: string, targets = "[data-shell-content]") {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { scope: targets, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    if (await page.locator("main [data-phone-list-head]").count()) expect.soft(await phoneListOrderProblems(page), `${name} ${mode} header order`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/gaps-${name}-390-${mode}.png` });
  }
  await scheme(page, "light");
}
/** The prototype comparison size (390 × 844 at 2x), one shot per colour scheme. */
async function twinShots(browser: Browser, page: Page, url: string, name: string, ready: string) {
  for (const mode of ["light", "dark"] as const) {
    const twin = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: mode, reducedMotion: "reduce" });
    const phone = await twin.newPage();
    await phone.goto(url);
    await expect(phone.locator(ready).first()).toBeVisible();
    await scheme(phone, mode);
    await phone.screenshot({ path: `${dir}/harvest/${name}-${mode}.png` });
    await twin.close();
  }
}
async function seedDemo(email: string) {
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const [database, admin, keys] = await Promise.all(["database", "admin", "crm-keys"].map((suffix) => readFile(`${mailbox}.${suffix}`, "utf8")));
  const { stdout } = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], {
    env: { ...process.env, ...JSON.parse(keys), NODE_ENV: "test", HARVEST_ENV: "test", HARVEST_DEMO_SEED: "1", DATABASE_URL: database, HARVEST_DEMO_ADMIN_URL: admin, HARVEST_DEMO_OWNER_EMAIL: email },
    timeout: 240_000 });
  return JSON.parse(stdout.trim().split("\n").at(-1)!) as { tenantId: string; people: number; starred: number };
}

test("phone gaps: empty Home sections, demo People rows, chips and stars, Home with data, light and dark", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(`${dir}/harvest`, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  const email = await signIn(page);
  const main = page.locator("main");
  const headings = unifiedNavOn ? ["Favorites", "My work", "Active projects", "Recent", "Pinned"] : ["Your communities", "Quick actions", "Ministry analytics", "Notifications", "Today’s focus"];

  // An empty ministry: every section the owner may read still shows, with a short empty line.
  // One owned ministry per account: the empty ministry belongs to someone else (this person is its admin); the demo ministry below is this person's own.
  const empty = await ministryOwnedBy(browser, email, "Empty Fellowship");
  await page.goto(`/workspaces/${empty}/home`);
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(headings);
  // The unified phone Home body (UI rework R2): each group the owner may read shows with a short empty line.
  if (unifiedNavOn) for (const [group, text] of [["favorites", "No favorites yet"], ["myWork", "Nothing due today"], ["activeProjects", "No active projects"], ["recent", "Nothing opened yet"], ["pinned", "Pin people and projects from their ••• menu"]] as const) {
    if (group !== "favorites") await expect(main.locator(`[data-home-group="${group}"]`)).toContainText(text);
  } else {
    await expect(main.locator('[data-home-empty="communities"]')).toHaveText("No communities yet");
    await expect(main.locator('[data-home-figure="contacts"] [data-home-figure-empty]')).toHaveText("No contacts yet");
    await expect(main.locator('[data-home-figure="giving"] [data-home-figure-empty]')).toHaveText("No gifts yet");
    await expect(main.locator('[data-home-empty="notifications"]')).toHaveText("No notifications");
    await expect(main.locator('[data-home-empty="focus"]')).toHaveText("Nothing due today");
  }
  await audit(page, "home-empty");
  await twinShots(browser, page, `/workspaces/${empty}/home`, "home-empty", unifiedNavOn ? '[data-home-group="myWork"]' : '[data-home-empty="focus"]');

  // The demo ministry (forty synthetic people, tags, organizations, stars, gifts, communities, tasks and events).
  const demo = await seedDemo(email);
  expect(demo.people).toBe(40);
  // The seed runs outside the test server, so its church starts with the People features off, as a new one does: switch both on.
  expect((await page.request.patch(`/api/workspaces/${demo.tenantId}/people-features`, { headers: { origin }, data: { organizations: true, pipelines: true } })).ok()).toBe(true);
  const root = `/workspaces/${demo.tenantId}`;

  // People (founder rule, 5 Dec 2026): the search with More and add on its row, the chips, then the count line (no visible title); "role ·
  // organization" rows with a star.
  await page.goto(`${root}/crm/people`);
  await expect(main.locator("h1").first()).toHaveCSS("clip", "rect(0px, 0px, 0px, 0px)");
  await expect(main.locator("[data-phone-count]")).toHaveText("40 people");
  const chips = main.getByRole("navigation", { name: "Show" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Partner", "Volunteer", "Follow-ups", "Starred"]);
  await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  // The list is sorted by name, twenty to a page.
  const daniel = main.locator("[data-phone-rows] li", { hasText: "Daniel Stan" });
  await expect(daniel).toContainText("Partner · Bridge Ministry");
  // Rows end with the viewer's star, not a chevron (founder decision, 21 Dec 2026), in both phone menus.
  await expect(daniel.getByRole("button", { name: "Remove star from Daniel Stan" })).toHaveAttribute("aria-pressed", "true");
  await expect(main.locator("[data-phone-rows] li", { hasText: "Dora Rhodes" })).toContainText("Youth Network");
  await expect(main.locator("[data-phone-rows]")).not.toContainText(/Email (granted|withdrawn)|No email consent/);
  await audit(page, "people");
  await twinShots(browser, page, `${root}/crm/people`, "people", "[data-phone-rows] li");

  // The Starred chip lists the owner's own stars; starring another person adds it (optimistic, then saved).
  await chips.getByRole("button", { name: "Starred" }).click();
  await expect(page).toHaveURL(/starred(~|%7E)is(~|%7E)true/);
  await expect(main.locator("[data-phone-rows] li")).toHaveCount(demo.starred);
  await chips.getByRole("button", { name: "Partner" }).click();
  await expect(chips.getByRole("button", { name: "Partner" })).toHaveAttribute("aria-pressed", "true");
  const partners = await main.locator("[data-phone-rows] li").count();
  expect(partners).toBeGreaterThan(0);
  await expect(main.locator("[data-phone-rows] li").first()).toContainText("Partner");
  // Follow-ups lists people with an open follow-up case (none in the demo): the chip is its one filter.
  await chips.getByRole("button", { name: "Follow-ups" }).click();
  await expect(page).toHaveURL(/follow_up(~|%7E)is(~|%7E)true/);
  await expect(chips.getByRole("button", { name: "Follow-ups" })).toHaveAttribute("aria-pressed", "true");
  await chips.getByRole("button", { name: "All" }).click();
  const andrei = main.locator("[data-phone-rows] li", { hasText: "Andrei Pop" });
  // The star is optimistic and saved by a request: wait for the save before reloading, or the reload cancels it.
  const saved = page.waitForResponse((response) => response.url().includes("/contacts/") && response.url().endsWith("/star") && response.request().method() === "PUT");
  await andrei.getByRole("button", { name: "Star Andrei Pop" }).click();
  await expect(andrei.getByRole("button", { name: "Remove star from Andrei Pop" })).toHaveAttribute("aria-pressed", "true");
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(main.locator("[data-phone-rows] li", { hasText: "Andrei Pop" }).getByRole("button", { name: "Remove star from Andrei Pop" })).toBeVisible();
  // Consent stays on the person page.
  await main.locator("[data-phone-rows] li", { hasText: "Elena Radu" }).getByRole("link").click();
  await expect(main.getByRole("heading", { level: 1, name: "Elena Radu" })).toBeVisible();
  const consent = main.getByRole("navigation", { name: "Record sections" }).getByRole("button", { name: "Consent history" });
  await consent.click();
  await expect(consent).toHaveAttribute("aria-pressed", "true");
  await expect(main).toContainText(/newsletter/i);

  // Home with data: the same four sections, filled.
  await page.goto(`${root}/home`);
  await expect(main.getByRole("heading", { level: 2 }).first()).toHaveText(headings[0]);
  for (const heading of headings) await expect(main.getByRole("heading", { level: 2, name: heading })).toBeVisible();
  if (unifiedNavOn) await expect(main.locator("[data-home-work-row]").first()).toBeVisible();
  else {
    await expect(main.locator("[data-home-communities] a")).toHaveCount(3);
    await expect(main.locator('[data-home-figure="contacts"]')).toContainText("40");
    await expect(main.locator("[data-home-figure-empty]")).toHaveCount(0);
    await expect(main.locator("[data-home-focus] li").first()).toBeVisible();
    await expect(main.locator("[data-home-empty]")).toHaveCount(0);
  }
  await audit(page, "home");
  await twinShots(browser, page, `${root}/home`, "home", unifiedNavOn ? "[data-home-work-row]" : "[data-home-focus]");

  // Feature pages keep the section names in the top pill and show no title (founder, 4 Dec 2026): Organizations, Tasks and Office mail.
  // Every phone list header follows the same order (founder rule, 5 Dec 2026), audited light and dark with axe.
  for (const [path, name] of (unifiedNavOn
    // With the unified menu Organizations is a page of Connect's People and Tasks a page of its Projects: both show Connect's sections, the open one named by its open page.
    ? [["crm/companies", "organizations", ["Organizations", "Projects", "Services", "Communities", "Connections"]], ["crm/tasks", "tasks", ["People", "Tasks", "Services", "Communities", "Connections"]]]
    : [["crm/companies", "organizations", ["CRM", "Connect", "Giving"]], ["crm/tasks", "tasks", ["Overview", "Office", "Ministry"]]]) as readonly (readonly [string, string, readonly string[]])[]) {
    await page.goto(`${root}/${path}`);
    await expect(main.locator("h1").first()).toHaveCSS("clip", "rect(0px, 0px, 0px, 0px)");
    await expect(main.locator("[data-phone-count]")).toBeVisible();
    await audit(page, name, name === "tasks" ? "main [data-phone-list-head]" : undefined);
    await twinShots(browser, page, `${root}/${path}`, `pill-${name}`, "main [data-phone-count]");
  }
  // Products: two synthetic courses, so the search, the type chips and the count line all show.
  for (const title of ["Pray daily", "Serving well"]) {
    const response = await post(page, `/api${root}/catalog`, { kind: "course", slug: `${title.toLowerCase().replace(" ", "-")}-${Date.now().toString(36)}`, title, summary: "Synthetic course.", visibility: "hidden", lessons: [] });
    expect(response.status(), `create ${title}`).toBeLessThan(300);
  }
  await page.goto(`${root}/products`);
  // The unified menu keeps the count line for screen readers only, as the navigation reference draws none.
  if (unifiedNavOn) await expect(main.locator("[data-phone-count]")).toHaveText("2 products");
  else await expect(main.locator("[data-phone-count]")).toBeVisible();
  await expect(main.getByRole("navigation", { name: "Type" })).toBeVisible();
  await audit(page, "products");

  // Desktop: the table keeps its header row with the count badge and draws the viewer's star beside each name; the saved-view chips stay. The phone list
  // header adds no layout there. People's header is one bar with the title left of the search (founder, point 56.2); Tasks still stacks them.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${root}/crm/people`);
  await expect(main.locator("h1").first()).toContainText("40");
  await expect(main.locator("[data-phone-count]")).toBeHidden();
  for (const path of ["crm/people", "crm/tasks"]) {
    if (path !== "crm/people") await page.goto(`${root}/${path}`);
    const head = main.locator("[data-phone-list-head]").first();
    expect(await head.evaluate((el) => getComputedStyle(el).display), `${path} desktop header display`).toBe("block");
    const [title, search] = [await main.locator("h1").first().boundingBox(), await main.getByRole("searchbox").first().boundingBox()];
    if (path === "crm/people") {
      // Left of the search, inside the same bar, no overlap.
      expect(title!.x + title!.width, `${path} desktop title left of the search`).toBeLessThanOrEqual(search!.x);
      expect(Math.abs(title!.y + title!.height / 2 - (search!.y + search!.height / 2)), `${path} desktop title in the search's bar`).toBeLessThanOrEqual(3);
    } else expect(title!.y + title!.height, `${path} desktop title above the search`).toBeLessThanOrEqual(search!.y);
    expect(title!.height, `${path} desktop title shown`).toBeGreaterThan(20);
    await expect(main.locator("[data-list-add]")).toBeHidden();
    await scheme(page, "dark");
    await page.screenshot({ path: `${dir}/gaps-${path.split("/")[1]}-1280-dark.png` });
    await scheme(page, "light");
    await page.screenshot({ path: `${dir}/gaps-${path.split("/")[1]}-1280-light.png` });
  }
  await page.goto(`${root}/crm/people`);
  // Wait for the table's rows first: a count taken before they are drawn says nothing.
  const table = main.getByRole("grid");
  await expect(table.getByRole("row")).toHaveCount(21);
  await expect(main.getByRole("button", { name: /^(Star|Remove star from) / })).toHaveCount(20);
  await expect(table.getByRole("button", { name: /^(Star|Remove star from) / })).toHaveCount(20);
  await expect(main.locator("[data-phone-rows]")).toBeHidden();
  await expect(main.getByRole("navigation", { name: "Show" })).toBeHidden();
  expect(errors).toEqual([]);
});
