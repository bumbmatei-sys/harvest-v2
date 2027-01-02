import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { addMember } from "./helpers/follow-up";
import { settleForAxe } from "./helpers/settle";
import { closePageMenu, openPageMenu, openSection, openTab, pageMenuTrigger, tabItem, tabNames, sidebar, unifiedNavOn } from "./helpers/unified-nav";
import { webkitNoise } from "./helpers/webkit";

// Unified menu on the desktop (founder direction, 17 Dec 2026): five destinations in the floating sidebar, each with its sections; deeper pages are the
// in-screen tab row. No mode switcher. Synthetic data and the local test database only. Screenshots go to UNIFIED_NAV_SHOTS (default
// test-results/unified-nav), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav";

const axe = async (page: Page) => {
  await expect(page).not.toHaveTitle(""); // the document title streams in after the shell
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
};
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function settled(page: Page) { await expect(page.locator("[data-hydrated=true]")).toBeVisible(); }
/** A real working surface: the app's own screen rendered, not a missing page or an error boundary. */
async function expectScreen(page: Page) {
  await settled(page);
  await expect(page.locator("main#main-content")).toBeVisible();
  await expect(page.getByText(/This page could not be found|Page not found|Couldn’t load this page|Application error|Something went wrong/i)).toHaveCount(0);
}
const destinations = ["Home", "Connect", "Inbox", "Publish", "Manage"];

test("flag off: the earlier three-mode menu renders exactly as before", async ({ page }) => {
  test.skip(unifiedNavOn, "parity run uses HARVEST_UNIFIED_NAV=disabled");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await settled(page);
  await expect(page.getByRole("tablist", { name: "Menu mode" })).toBeVisible();
  await expect(page.locator("[data-unified-nav]")).toHaveCount(0);
  await expect(page.locator("[data-section-page-menu]:visible")).toHaveCount(0);
  await expect(sidebar(page).getByRole("link", { name: "Organizations", exact: true })).toBeVisible();
});

test("desktop: five destinations, no mode switcher, every destination opens a working screen, deep links and tabs", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu is on");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => { if (!webkitNoise(page, error.message)) errors.push(error.message); });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/home`);
  await settled(page);
  const menu = sidebar(page);

  // Five destinations, in order, as links; the mode switcher and its shortcuts are gone.
  await expect(page.locator("[data-unified-nav]")).toHaveCount(1);
  await expect(menu.locator("[data-nav-destination-link]")).toHaveText(destinations);
  await expect(page.getByRole("tablist", { name: "Menu mode" })).toHaveCount(0);
  await expect(page.locator("[data-mode-switcher]")).toHaveCount(0);
  for (const old of ["Office", "Ministry", "Giving", "Social media", "Newsletter", "Website", "Commerce"]) await expect(menu.getByRole("button", { name: old, exact: true })).toHaveCount(0);
  // Create first, the Discover shortcut next, then the destinations; AI is not a destination (it stays the shell's own assistant button).
  await expect(menu.getByRole("button", { name: "Create", exact: true })).toBeVisible();
  await expect(menu.locator("[data-sidebar-top] a")).toHaveText(["Discover"]);
  await expect(menu.getByRole("link", { name: "Assistant", exact: true })).toHaveCount(0);
  // The open destination's sections, one level, the open one marked.
  await expect(menu.getByRole("link", { name: "Today", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(menu.locator('[data-nav-dot="active"]')).toHaveCount(1);
  // Only the open destination is unfolded; the others unfold with their chevron.
  await expect(menu.getByRole("link", { name: "People", exact: true })).toHaveCount(0);
  for (const name of ["Connect", "Inbox", "Publish", "Manage"]) await menu.getByRole("button", { name: `Show ${name} sections` }).click();
  for (const name of ["Today", "My tasks", "Calendar", "Activity", "People", "Projects", "Services", "Communities", "Connections", "Content", "Public", "Analytics", "Finance", "Products", "Files", "Automations", "Reports"]) {
    await expect(menu.getByRole("link", { name, exact: true }).first(), name).toBeVisible();
  }
  // Calendar appears under Home and under Publish, so the second one is the Publish section.
  expect(await menu.getByRole("link", { name: "Calendar", exact: true }).count()).toBe(2);
  // A section folds and unfolds with the chevron beside its destination.
  await menu.getByRole("button", { name: "Hide Connect sections" }).click();
  await expect(menu.getByRole("link", { name: "Projects", exact: true })).toHaveCount(0);
  await menu.getByRole("button", { name: "Show Connect sections" }).click();
  await expect(menu.getByRole("link", { name: "Projects", exact: true })).toBeVisible();
  await page.mouse.move(900, 500);

  // Every destination opens a real, working screen; the section it opens on is marked in the sidebar.
  for (const name of destinations) {
    const link = menu.locator("[data-nav-destination-link]").filter({ hasText: new RegExp(`^${name}$`) });
    const href = await link.getAttribute("href");
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/[/.]/g, "\\$&")}$`));
    await expectScreen(page);
    await expect(menu.locator('a[aria-current="page"]').filter({ hasNot: page.locator("[data-nav-destination-link]") })).toHaveCount(1);
  }

  // Deep links to old pages still work and open under their new section.
  const deep: [string, string][] = [["/crm/pipelines", "People"], ["/crm/companies", "People"], ["/campaigns", "Projects"], ["/connect/links", "Connections"], ["/giving/ledger", "Finance"], ["/files", "Files"], ["/crm/tasks", "My tasks"], ["/crm/reports", "Reports"], ["/home/activity", "Activity"]];
  for (const [path, section] of deep) {
    await page.goto(`${root}${path}`);
    await expectScreen(page);
    await expect(menu.getByRole("link", { name: section, exact: true }), `${path} sits under ${section}`).toHaveAttribute("aria-current", "page");
  }

  // The section's other pages are the page header title's dropdown ("People ▾"), shown on the section's own list page.
  await page.goto(`${root}/crm/people`);
  await expectScreen(page);
  const title = pageMenuTrigger(page);
  await expect(title).toHaveText("People");
  expect(await tabNames(page)).toEqual(["People", "Organizations", "Pipelines", "Volunteers", "Ministers", "Imports", "Audience"]);
  await expect(await tabItem(page, "People")).toHaveAttribute("aria-current", "page");
  await closePageMenu(page);
  await openTab(page, "Organizations");
  await expect(page).toHaveURL(new RegExp(`${root}/crm/companies$`));
  await expect(menu.getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await openTab(page, "Pipelines");
  await expect(page).toHaveURL(new RegExp(`${root}/crm/pipelines$`));
  await expect(title).toHaveText("Pipelines");

  // The last section opened in a destination is the one its header opens next time.
  await openSection(page, "Connections");
  await expect(page).toHaveURL(new RegExp(`${root}/connect/links$`));
  await openSection(page, "Today");
  await expect(page).toHaveURL(new RegExp(`${root}/home$`));
  await menu.locator("[data-nav-destination-link]").filter({ hasText: /^Connect$/ }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/connect/links$`));
  await openSection(page, "People");
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people$`));
  await expect(menu.getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await openSection(page, "Today");
  await expect(page).toHaveURL(new RegExp(`${root}/home$`));
  await menu.locator("[data-nav-destination-link]").filter({ hasText: /^Connect$/ }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people$`));

  // Collapsed icon rail: one icon per destination, a flyout of its sections.
  await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toHaveCount(1);
  const rail = sidebar(page);
  // The collapsed sidebar: a 40px round button with its name under it (founder, 22 Dec 2026).
  for (const name of destinations) {
    const entry = rail.getByRole("button", { name, exact: true });
    await expect(entry).toContainText(name);
    expect((await entry.locator("span").first().boundingBox())!.width, name).toBe(40);
  }
  await rail.getByRole("button", { name: "Connect", exact: true }).click();
  const flyout = page.getByRole("menu");
  await expect(flyout.getByRole("menuitem")).toHaveText(["People", "Projects", "Services", "Communities", "Connections"]);
  await expect(flyout.getByRole("menuitem", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await page.mouse.move(900, 500);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await axe(page);
    await page.screenshot({ path: `${dir}/desktop-1440-rail-${mode}.png` });
  }
  await scheme(page, "light");
  await page.locator('[data-shell-header] [data-sidebar="trigger"]').click();
  await expect(page.locator('[data-slot="sidebar"][data-state="expanded"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("desktop screenshots: each destination's first screen, light and dark, with axe", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu is on");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await settled(page);
  const menu = sidebar(page);
  const seen = new Set<string>();
  for (const name of destinations) {
    const link = menu.locator("[data-nav-destination-link]").filter({ hasText: new RegExp(`^${name}$`) });
    const href = (await link.getAttribute("href"))!;
    await link.click();
    // Each destination must really navigate: its own address, its destination marked, a page that differs from the last one.
    await expect(page).toHaveURL(new RegExp(`${href.replace(/[/.]/g, "\\$&")}$`));
    await expect(menu.locator(`[data-nav-destination="${name.toLowerCase()}"] [data-nav-destination-link]`)).toHaveAttribute("data-current-section", "true");
    expect(seen.has(href), `${name} opens its own page`).toBe(false);
    seen.add(href);
    await expectScreen(page);
    await page.mouse.move(900, 500);
    for (const mode of ["light", "dark"] as const) {
      await scheme(page, mode);
      await axe(page);
      await page.screenshot({ path: `${dir}/desktop-1440-${name.toLowerCase()}-${mode}.png` });
    }
    await scheme(page, "light");
  }
  // The phone screenshots are taken by unified-nav-phone.spec.ts.
});

test("desktop widths: 1920, 1440, 1280 and 1024 with the unified sidebar, no overflow, axe, light and dark", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu is on");
  test.setTimeout(420_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const width of [1920, 1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/workspaces/${tenant}/crm/people`);
    await expectScreen(page);
    await expect(page.locator("[data-unified-nav]")).toBeVisible();
    await expect(pageMenuTrigger(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px overflow`).toBeLessThanOrEqual(0);
    for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await axe(page); }
    await scheme(page, "light");
  }
  // Below 1024px the sidebar is the phone drawer and the phone menu owns navigation; the page title dropdown is the same piece.
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expectScreen(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("desktop role gates: a viewer and a member see only what the earlier menu showed them", async ({ page, browser }) => {
  test.skip(!unifiedNavOn, "the earlier menu is on");
  test.setTimeout(420_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`);
  await viewer.page.goto(`${root}/home`);
  await settled(viewer.page);
  const viewerMenu = sidebar(viewer.page);
  // A viewer reads: no Inbox, Publish or Finance, no Create, and no Imports or Reports pages (the earlier menu hid them too).
  await expect(viewerMenu.locator("[data-nav-destination-link]")).toHaveText(["Home", "Connect", "Manage"]);
  await expect(viewerMenu.getByRole("button", { name: "Create", exact: true })).toHaveCount(0);
  for (const name of ["Finance", "Automations", "Reports", "Email", "Social", "Content"]) await expect(viewerMenu.getByRole("link", { name, exact: true }), name).toHaveCount(0);
  await viewer.page.goto(`${root}/crm/companies`);
  await settled(viewer.page);
  await expect(await tabItem(viewer.page, "Imports")).toHaveCount(0);
  await expect(viewerMenu.getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await viewer.context.close();

  const member = await addMember(page, browser, "member", `/api/workspaces/${tenant}`);
  await member.page.goto(`${root}/crm/people`);
  await settled(member.page);
  const memberMenu = sidebar(member.page);
  await expect(memberMenu.getByRole("link", { name: "Finance", exact: true })).toHaveCount(0);
  await expect(memberMenu.getByRole("link", { name: "Email", exact: true })).toHaveCount(0);
  await expect(memberMenu.getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(await tabItem(member.page, "Imports")).toBeVisible();
  await member.context.close();
});

test("desktop title dropdown: People closed and open, light and dark, keyboard, axe", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier menu is on");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expectScreen(page);
  const title = pageMenuTrigger(page);
  await expect(title).toHaveAttribute("aria-haspopup", "menu");
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.mouse.move(900, 600);
    await page.screenshot({ path: `${dir}/desktop-1440-people-menu-closed-${mode}.png` });
    await openPageMenu(page);
    await expect(await tabItem(page, "People")).toHaveAttribute("aria-current", "page");
    await axe(page);
    await page.screenshot({ path: `${dir}/desktop-1440-people-menu-open-${mode}.png` });
    await closePageMenu(page);
  }
  await scheme(page, "light");
  // Keyboard: Enter opens, arrows move, Enter on an entry goes there; Escape closes and keeps focus on the title.
  await title.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(title).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "People", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Organizations", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/crm/companies$`));
  await expect(title).toHaveText("Organizations");
});
