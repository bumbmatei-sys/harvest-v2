import { expect, type Page } from "@playwright/test";

/** The ministry sidebar. Its name is "Ministry navigation" with the unified menu and with the single-sidebar emergency path alike. */
export const sidebar = (page: Page) => page.getByRole("navigation", { name: /^Ministry navigation/ });
/** Whether this run exercises the unified menu (the default) or the earlier menus (HARVEST_UNIFIED_NAV=disabled, the parity run). */
export const unifiedNavOn = process.env.HARVEST_UNIFIED_NAV !== "disabled";
/** A section of the unified menu (a link in the sidebar), opened by its name; the destination it belongs to unfolds first when it is folded. */
export async function openSection(page: Page, name: string) {
  const link = sidebar(page).getByRole("link", { name, exact: true });
  const folded = sidebar(page).getByRole("button", { name: /^Show .* sections$/ });
  // Each click turns that button into "Hide ...", so the first folded one is looked up again every time.
  for (let guard = 0; guard < 6 && !(await link.first().isVisible()) && (await folded.count()) > 0; guard++) await folded.first().click();
  await link.first().click();
}
/** The page title's dropdown (a section's other pages), as shown on the screen in view; absent for a section with one page. */
export const pageMenuTrigger = (page: Page) => page.locator("[data-section-page-menu]:visible");
/** Phones (R1): the pages of the open app are the page picker under the title, links in a row; desktop keeps the breadcrumb dropdown. */
const onPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;
/** The app's pages on a phone: the sheet the title opens (the header title's "People ▾"), drawn only while open. */
export const phonePicker = (page: Page) => page.locator("[data-phone-page-sheet]");
/** Opens the title dropdown when it is closed. */
export async function openPageMenu(page: Page) {
  if (onPhone(page)) {
    if (!(await phonePicker(page).isVisible())) await page.locator("[data-phone-identity]").click();
    await expect(phonePicker(page), "the app's page picker").toBeVisible(); return;
  }
  const trigger = pageMenuTrigger(page).first();
  // The dropdown must be there: an absence check ("the menu does not list X") is only real when the menu is drawn, so a missing one fails here.
  await expect(trigger, "the section's title dropdown").toBeVisible();
  // The title scrolls away with the screen: bring it back first (a person scrolls up), so the menu opens against a trigger that is not moving.
  await trigger.scrollIntoViewIfNeeded();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(page.getByRole("menu")).toBeVisible();
}
/** Closes the title dropdown when it is open. */
export async function closePageMenu(page: Page) {
  // On a phone the pages are a modal sheet: it must be closed before the page behind it is used again (the page drops out of the role tree while it is open).
  if (onPhone(page)) { if (await phonePicker(page).isVisible()) { await page.keyboard.press("Escape"); await expect(phonePicker(page)).toBeHidden(); } return; }
  const trigger = pageMenuTrigger(page).first();
  if ((await trigger.count()) > 0 && (await trigger.getAttribute("aria-expanded")) === "true") { await page.keyboard.press("Escape"); await expect(page.getByRole("menu")).toHaveCount(0); }
}
/** A page of the open section: its entry in the title dropdown (People | Organizations | Pipelines ...), opened first. */
export async function tabItem(page: Page, name: string) {
  await openPageMenu(page);
  return onPhone(page) ? phonePicker(page).getByRole("link", { name, exact: true }) : page.getByRole("menuitem", { name, exact: true });
}
/** The names of the section's pages, in the dropdown's order. */
export async function tabNames(page: Page) {
  await openPageMenu(page);
  const names = (await (onPhone(page) ? phonePicker(page).getByRole("link") : page.getByRole("menuitem")).allInnerTexts()).map((text) => text.trim());
  await closePageMenu(page);
  return names;
}
/** The links of the section's pages, in the dropdown's order. */
export async function tabHrefs(page: Page) {
  await openPageMenu(page);
  const hrefs = await (onPhone(page) ? phonePicker(page).getByRole("link") : page.getByRole("menuitem")).evaluateAll((items) => items.map((item) => item.getAttribute("href")));
  await closePageMenu(page);
  return hrefs;
}
export async function openTab(page: Page, name: string) {
  const item = await tabItem(page, name);
  await item.click();
  // On a phone the entry is a row of the title's page sheet, which closes on the choice (the row is gone with it).
  if (onPhone(page)) { await expect(phonePicker(page)).toBeHidden(); return; }
  await expect(pageMenuTrigger(page).first()).toHaveText(name);
  await expect(page.getByRole("menu")).toHaveCount(0); // the closing menu is gone before the next scroll or click
}
/**
 * One page of the ministry the way a person opens it. With the unified menu: its section in the sidebar, then its tab when it is not the section's
 * first page. With the earlier menus (parity run): the page's own sidebar link, named `name`.
 */
export async function openPage(page: Page, name: string, where: { section: string; tab?: string }) {
  if (!unifiedNavOn) { await sidebar(page).getByRole("link", { name, exact: true }).click(); return; }
  await openSection(page, where.section);
  if (where.tab) await openTab(page, where.tab);
}
/** Whether the menu offers the page: a sidebar link with the earlier menus, the title dropdown entry (or the section for a section's first page) with the unified one. */
export async function pageLink(page: Page, name: string, where: { section: string; tab?: string }) {
  if (!unifiedNavOn) return sidebar(page).getByRole("link", { name, exact: true });
  return where.tab ? tabItem(page, where.tab) : sidebar(page).getByRole("link", { name: where.section, exact: true });
}
/** Phone: the bottom bar, the top row of sections, and the open section's other pages (the earlier floating page pill row, or with the unified menu the title dropdown of the screen). */
export const phoneBar = (page: Page) => page.getByRole("navigation", { name: "Main menu" });
/** The phone page picker under the title (R1): the open app's pages, shown only when it has several. */
export const phoneTopRow = (page: Page) => page.locator("[data-phone-page-sheet]");
export const phonePages = (page: Page) => page.locator("[data-phone-dock]").getByRole("navigation", { name: "Pages" });
/** One entry of the open section's other pages on a phone: the title dropdown's entry (opened first) with the unified menu, the dock's page pill before; the first one when no name is given. */
export async function phonePageEntry(page: Page, name?: string) {
  if (!unifiedNavOn) { const links = phonePages(page).getByRole("link"); return name ? links.filter({ hasText: name }).first() : links.first(); }
  await openPageMenu(page);
  const items = onPhone(page) ? phonePicker(page).getByRole("link") : page.getByRole("menuitem");
  return name ? (onPhone(page) ? phonePicker(page).getByRole("link", { name, exact: true }) : page.getByRole("menuitem", { name, exact: true })) : items.first();
}

/**
 * The phone's add action for a list screen. With the unified menu the header's own add is hidden and the blue square button runs it: that button is tapped when it
 * shows (a list with items), else the empty state's own Add is the way and the hidden header add is clicked as the button would. With the earlier menus the header add is tapped.
 */
export async function tapAdd(page: Page, scope: ReturnType<Page["locator"]> = page.locator("main")) {
  if (!unifiedNavOn) { await scope.locator("[data-list-add]:visible").first().click(); return; }
  await scope.locator("[data-list-add]").first().evaluate((button) => (button as HTMLElement).click());
}

/** The unified phone's filter button opens the Sort & filter sheet first; its "More filters" row then opens the builder. A no-op where the builder opened directly. */
export async function moreFilters(page: Page) {
  const more = page.getByRole("button", { name: "More filters", exact: true });
  if (await more.isVisible({ timeout: 1_500 }).catch(() => false)) await more.click();
}
/**
 * Opens a list's filter builder the way a person does. Desktop and the earlier phone menu: the Filters button. The unified phone (R4, the navigation reference) keeps the
 * filter behind •••: the ••• button, its "Sort & filter" row, then "More filters" (a no-op where the builder opened directly).
 */
export async function openFilters(page: Page) {
  // Decided by the screen size, not by what is drawn yet (the builder hydrates after the first paint): the unified phone has no filter button.
  if (unifiedNavOn && onPhone(page)) {
    await page.locator("main [data-phone-more]").click();
    await page.getByRole("button", { name: "Sort & filter", exact: true }).click();
  } else await page.getByRole("button", { name: "Filters", exact: true }).click();
  await moreFilters(page);
}
/** A control the unified phone hides behind its floating button (the list header's add): clicks it like the floating button does. */
export async function pressHidden(locator: ReturnType<Page["locator"]>) {
  if (await locator.isVisible().catch(() => false)) await locator.click(); else await locator.evaluate((el) => (el as HTMLElement).click());
}

/** The phone dock (R1, founder's navigation reference): Home, Inbox, People, the tools button and the +. */
export const phoneDock = (page: Page) => page.locator("[data-app-dock]");
/** Tools that share a tile in the ministry drawer (founder's twelve tiles): the tile opens the first, the header's title lists the rest. */
const inTile: Record<string, string> = { Projects: "Workspace", Tasks: "Workspace", Calendar: "Workspace", Finance: "Finances", Giving: "Finances", Communities: "Products", Courses: "Products" };
/** Opens an app from the dock's grid the way a person does: the tools button, then the app (or its tile, then the app in the header's list). */
export async function openDockApp(page: Page, name: string) {
  const tools = phoneDock(page).getByRole("button", { name: "Open applications" });
  // A click before the page has hydrated does nothing on a slow (dev) server, so the open is retried.
  await expect(async () => {
    if ((await tools.getAttribute("aria-expanded")) !== "true") await tools.click();
    await expect(page.locator("[data-app-grid]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const grid = page.locator("[data-app-grid]"), own = grid.getByRole("link", { name, exact: true });
  if (await own.count()) return own.click();
  const tile = inTile[name]!;
  await grid.getByRole("link", { name: tile, exact: true }).click();
  await expect(grid).toHaveCount(0);
  // The grid closes before the tile's screen arrives: wait for the header to name one of the tile's tools.
  const inside = Object.keys(inTile).filter((tool) => inTile[tool] === tile).join("|");
  await expect(page.locator("[data-phone-destination]")).toHaveText(new RegExp(`^(${inside}|Store)$`), { timeout: 30_000 });
  await page.locator("button[data-phone-identity]").click();
  await page.locator("[data-phone-page-sheet]").getByRole("link", { name, exact: true }).click();
}
