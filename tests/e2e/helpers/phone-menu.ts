import { expect, type Page } from "@playwright/test";
import { smallTouchTargets } from "./touch-targets";

/**
 * Phones get the phone menu by default (founder approval, 4 Dec 2026): the top bar's section pills, the dock's page pills and the bottom tabs.
 * Presses Tab from the top of the page and returns the phone menu links (by href) Tab never reached, and the phone menu controls whose tap area
 * (their own box or the invisible extension around a 32px or 34px pill, see touch-targets.ts) is under 44px tall.
 */
export async function phoneMenuKeyboardAndTargets(page: Page, presses = 250) {
  const menu = "[data-phone-sections] a, [data-phone-dock] a";
  const expected = new Set(await page.locator(menu).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))));
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.getSelection()?.removeAllRanges(); });
  for (let press = 0; press < presses && expected.size; press++) {
    await page.keyboard.press("Tab");
    expected.delete(await page.evaluate((selector) => document.activeElement?.matches(selector) ? document.activeElement.getAttribute("href") : null, menu));
  }
  return { unreached: [...expected], small: await smallTouchTargets(page, { scope: ":is([data-phone-sections], [data-phone-dock])", heightOnly: true }) };
}

/**
 * Below 1024px a CRM record page (person, organization, deal) is one full-screen view whose regions are pill tabs (Harvest Mobile M4): Overview,
 * Activity and, on a person, Consent history. Opens `name` there. From 1024px every region shows and the history region has its own tab list, so
 * this clicks that tab when it exists (Consent history) and otherwise does nothing.
 */
export async function openRecordTab(page: Page, name: "Overview" | "Activity" | "Consent history") {
  if (page.viewportSize()!.width < 1024) {
    const tab = page.getByRole("navigation", { name: /^(Record|Journey card) sections$/ }).getByRole("button", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true");
  } else if (name === "Consent history") await page.getByRole("tab", { name, exact: true }).click();
}

/**
 * Phones hide the bottom tab bar while the page scrolls down (founder, 12 Dec 2026; src/components/phone-nav/scroll-chrome.ts). A spec that
 * scrolled to the middle of a page and then uses a tab calls this first: it scrolls the page's scroller back to the top, as a person would to
 * bring the tab bar back, and waits until the tab bar is shown again.
 */
export async function revealPhoneTabs(page: Page) {
  await page.evaluate(() => { for (const element of [document.scrollingElement, document.getElementById("main-content")]) element?.scrollTo(0, 0); });
  await expect(page.locator("html")).not.toHaveAttribute("data-chrome-hidden");
}
