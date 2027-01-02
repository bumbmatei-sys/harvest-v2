import type { Page } from "@playwright/test";

/**
 * Runs the expectations about the offline screen and, when one fails, says which page was really there: the offline one, a blank one, or
 * the online page because the browser was not offline after all.
 */
export async function saysWhichPage(page: Page, expectations: () => Promise<void>) {
  try {
    await expectations();
  } catch (error) {
    const shown = await page.evaluate(() => `address ${location.pathname}; title "${document.title}"; offline root ${document.getElementById("offline-root") ? "present" : "absent"}; browser says ${navigator.onLine ? "online" : "offline"}; text "${document.body.innerText.replace(/\s+/g, " ").slice(0, 160)}"`)
      .catch((problem: Error) => `not readable (${problem.message.split("\n")[0]})`);
    (error as Error).message += `\nPage shown: ${shown}`;
    throw error;
  }
}
