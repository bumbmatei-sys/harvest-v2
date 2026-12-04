import type { Page } from "@playwright/test";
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
