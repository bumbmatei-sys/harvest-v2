import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { addMember } from "./helpers/follow-up";
import { settleForAxe } from "./helpers/settle";
import { phoneMenuKeyboardAndTargets } from "./helpers/phone-menu";
import { closePageMenu, openPageMenu, pageMenuTrigger, tabItem, tabNames, unifiedNavOn } from "./helpers/unified-nav";

// Unified menu on the phone (founder direction, 17 Dec 2026): the bottom bar holds the five destinations and the top row the open destination's sections.
// There is no third persistent row: a section's other pages are the tab row inside the screen. Synthetic data and the local test database only.
// Screenshots go to UNIFIED_NAV_SHOTS (default test-results/unified-nav), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav";
const destinations = ["Home", "Connect", "Inbox", "Publish", "Manage"];

const axe = async (page: Page) => {
  await expect(page).not.toHaveTitle(""); // the document title streams in after the shell
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
};
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
const bar = (page: Page) => page.getByRole("navigation", { name: "Main menu" });
const topRow = (page: Page) => page.getByRole("navigation", { name: "Sections" });
async function expectScreen(page: Page) {
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(page.locator("main#main-content")).toBeVisible();
  await expect(page.getByText(/This page could not be found|Application error|Something went wrong/i)).toHaveCount(0);
}
async function ministry(page: Page) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
}

test("phone: five destinations in the bottom bar, their sections on top, no page pill row, the page title is a dropdown", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page);
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/crm/people`);
  await expectScreen(page);

  // The bottom bar: the five destinations (icons, names for screen readers); the open one marked. No AI tab.
  await expect(bar(page).getByRole("link")).toHaveText(destinations);
  await expect(bar(page).getByRole("link", { name: "Connect" })).toHaveAttribute("aria-current", "page");
  await expect(bar(page).getByRole("link", { name: "Assistant" })).toHaveCount(0);
  // The top row: the open destination's sections, People first.
  await expect(topRow(page).getByRole("link")).toHaveText(["People", "Projects", "Communities", "Connections"]);
  await expect(topRow(page).getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
  // Two persistent layers at most: no page pill row (the earlier floating row), no drawer; the dock holds only the bottom bar here.
  await expect(page.locator("[data-phone-dock] [data-phone-pages]")).toHaveCount(0);
  await expect(page.locator("[data-phone-dock]").getByRole("navigation", { name: "Pages" })).toHaveCount(0);
  await expect(page.locator("[data-phone-dock] nav")).toHaveCount(1);
  // The section's other pages are the screen title's dropdown ("People ▾"), which scrolls away with the screen: no third persistent layer.
  const title = pageMenuTrigger(page);
  await expect(title).toHaveText("People");
  expect(await tabNames(page)).toEqual(["People", "Organizations", "Pipelines", "Rota", "Teams", "Requests", "Availability", "Imports", "Audience", "Reports"]);
  await expect(page.locator("[data-phone-dock]").locator("[data-section-page-menu]")).toHaveCount(0);
  await expect(page.locator("[data-shell-header]").locator("[data-section-page-menu]:visible")).toHaveCount(1); // the open section tab in the header IS the page menu
  await expect(await tabItem(page, "People")).toHaveAttribute("aria-current", "page");
  expect((await title.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await (await tabItem(page, "Organizations")).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/companies$`));
  await expect(title).toHaveText("Organizations");
  await expect(topRow(page).locator('[aria-current="page"]')).toHaveText("Organizations"); // the open tab names the open page
  await expect(await tabItem(page, "Organizations")).toHaveAttribute("aria-current", "page");
  await closePageMenu(page);
  // Keyboard and 44px: every control of the bar and the top row is reachable and tall enough.
  const { unreached, small } = await phoneMenuKeyboardAndTargets(page);
  expect(unreached).toEqual([]);
  expect(small).toEqual([]);

  // Every destination opens a real screen on its first section; deep links to old pages open under their section.
  for (const name of destinations) {
    await bar(page).getByRole("link", { name }).click();
    await expect(bar(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    await expectScreen(page);
    await expect(page.locator("[data-phone-dock] [data-phone-pages]")).toHaveCount(0);
  }
  const deep: [string, string, string][] = [["/crm/pipelines", "Connect", "People"], ["/campaigns", "Connect", "Projects"], ["/connect/links", "Connect", "Connections"], ["/giving/ledger", "Manage", "Finance"], ["/files", "Manage", "Files"], ["/crm/tasks", "Connect", "Projects"], ["/home/activity", "Home", "Activity"], ["/crm/reports", "Connect", "People"]];
  for (const [path, destination, section] of deep) {
    await page.goto(`${root}${path}`);
    await expectScreen(page);
    await expect(bar(page).getByRole("link", { name: destination }), `${path} is under ${destination}`).toHaveAttribute("aria-current", "page");
    // The open tab names the open page (the page menu), so the section is found by its place in the row.
    const order: Record<string, string[]> = { Home: ["Today", "Calendar", "Activity"], Connect: ["People", "Projects", "Communities", "Connections"], Manage: ["Finance", "Products", "Files", "Automations"] };
    await expect(topRow(page).getByRole("link").nth(order[destination].indexOf(section)), `${path} is under ${section}`).toHaveAttribute("aria-current", "page");
  }

  // Hold (or ArrowUp on) a destination for its sections; the last section used in a destination is where a tap opens next time.
  await page.goto(`${root}/home`);
  await expectScreen(page);
  const connect = bar(page).getByRole("link", { name: "Connect" });
  await connect.focus();
  await page.keyboard.press("ArrowUp");
  const hold = page.locator("[data-hold-menu=connect]");
  await expect(hold.locator("[data-hold-item]")).toHaveText(["People", "Projects", "Communities", "Connections"]);
  await hold.locator("[data-hold-item=connections]").click();
  await expect(page).toHaveURL(new RegExp(`${root}/connect/links$`));
  await bar(page).getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/home$`));
  await bar(page).getByRole("link", { name: "Connect" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/connect/links$`));
  expect(errors).toEqual([]);
});

test("phone screenshots: each destination's first screen at 390, light and dark, with axe", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/home`);
  await expectScreen(page);
  for (const name of destinations) {
    await bar(page).getByRole("link", { name }).click();
    await expect(bar(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    await expectScreen(page);
    // The section tabs fit the width with no sideways scroll (the gap shrinks before they would overflow).
    expect(await page.locator("[data-phone-sections] ul").evaluate((list) => list.scrollWidth <= list.clientWidth + 1), `${name} tabs fit at 390`).toBe(true);
    for (const mode of ["light", "dark"] as const) {
      await scheme(page, mode);
      await axe(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} ${mode} overflow`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${dir}/phone-390-${name.toLowerCase()}-${mode}.png` });
    }
    await scheme(page, "light");
  }
});

test("phone role gates: a viewer and a member see only the destinations the earlier menu gave them", async ({ page, browser }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(420_000);
  const tenant = await ministry(page);
  const root = `/workspaces/${tenant}`;
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await viewer.page.goto(`${root}/home`);
  await expectScreen(viewer.page);
  await expect(bar(viewer.page).getByRole("link")).toHaveText(["Home", "Connect", "Manage"]);
  await viewer.page.goto(`${root}/crm/companies`);
  await expectScreen(viewer.page);
  await expect(topRow(viewer.page).getByRole("link")).toHaveText(["Organizations", "Projects", "Communities", "Connections"]); // the open tab names the open page
  await expect(await tabItem(viewer.page, "Imports")).toHaveCount(0);
  await expect(viewer.page.locator("[data-phone-dock]").getByRole("button", { name: "Create" })).toHaveCount(0);
  await viewer.context.close();
  const member = await addMember(page, browser, "member", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await member.page.goto(`${root}/home`);
  await expectScreen(member.page);
  await expect(bar(member.page).getByRole("link", { name: "Inbox" })).toHaveCount(0);
  await expect(bar(member.page).getByRole("link", { name: "Connect" })).toBeVisible();
  await member.context.close();
});

test("flag off: the earlier phone menu keeps its page pills", async ({ page }) => {
  test.skip(unifiedNavOn, "parity run uses HARVEST_UNIFIED_NAV=disabled");
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expectScreen(page);
  await expect(topRow(page).getByRole("link")).toHaveText(["CRM", "Connect", "Giving"]);
  await expect(page.locator("[data-phone-dock] [data-phone-pages]")).toBeVisible();
  await expect(page.locator("[data-section-page-menu]:visible")).toHaveCount(0);
});

test("phone title dropdown: People closed and open at 390, light and dark, 44px entries", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expectScreen(page);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/phone-390-people-menu-closed-${mode}.png` });
    await openPageMenu(page);
    for (const box of await page.getByRole("menuitem").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
    await axe(page);
    await page.screenshot({ path: `${dir}/phone-390-people-menu-open-${mode}.png` });
    await closePageMenu(page);
  }
  await scheme(page, "light");
});
