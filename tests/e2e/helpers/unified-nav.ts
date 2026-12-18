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
/** A page of the open section: the in-screen tab row at the top of the screen (People | Organizations | Pipelines ...). */
export const sectionTab = (page: Page, name: string) => page.locator("[data-section-tabs]:visible").getByRole("link", { name, exact: true });
export async function openTab(page: Page, name: string) {
  const tab = sectionTab(page, name);
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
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
/** Whether the menu offers the page: a sidebar link with the earlier menus, the tab (or the section for a section's first page) with the unified one. */
export function pageLink(page: Page, name: string, where: { section: string; tab?: string }) {
  return unifiedNavOn ? (where.tab ? sectionTab(page, where.tab) : sidebar(page).getByRole("link", { name: where.section, exact: true })) : sidebar(page).getByRole("link", { name, exact: true });
}

/** Phone: the bottom bar, the top row of sections, and the open section's other pages (the earlier floating page pill row, or with the unified menu the tab row inside the screen). */
export const phoneBar = (page: Page) => page.getByRole("navigation", { name: "Main menu" });
export const phoneTopRow = (page: Page) => page.getByRole("navigation", { name: "Sections" });
export const phonePages = (page: Page) => unifiedNavOn ? page.getByRole("navigation", { name: "In this section" }) : page.locator("[data-phone-dock]").getByRole("navigation", { name: "Pages" });
